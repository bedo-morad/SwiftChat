import { TestBed } from '@angular/core/testing';

import { KeycloakService } from './keycloak-service';

function jwt(name: string, lifespanSeconds: number): string {
  const now = Math.floor(Date.now() / 1000);
  return `h.${btoa(JSON.stringify({ sub: 'ada', name, iat: now, exp: now + lifespanSeconds }))}.s`;
}

/** Runs the real keycloak-js, with only its network requests replaced. */
describe('KeycloakService', () => {
  let service: KeycloakService;
  let login: ReturnType<typeof vi.fn>;
  const fetchMock = vi.fn();

  beforeEach(async () => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    TestBed.configureTestingModule({});
    service = TestBed.inject(KeycloakService);
    login = vi.fn();
    service.keycloak.login = login as any;
    // Same options as the app, without the iframe that needs a real Keycloak page.
    const init = service.keycloak.init;
    service.keycloak.init = options => init({ ...options, checkLoginIframe: false });
    await service.init();
    login.mockClear();
  });

  afterEach(() => vi.unstubAllGlobals());

  function signIn(token: string): void {
    Object.assign(service.keycloak, {
      token,
      tokenParsed: JSON.parse(atob(token.split('.')[1])),
      refreshToken: jwt('refresh', 1800),
      timeSkew: 0,
    });
  }

  function refreshReturns(token: string): void {
    fetchMock.mockImplementation(async () => new Response(
      JSON.stringify({ access_token: token, refresh_token: jwt('refresh', 1800) }),
    ));
  }

  it('keeps using a token that is not about to expire', async () => {
    const token = jwt('current', 300);
    signIn(token);

    expect(await service.getValidToken()).toBe(token);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([-60, 10])('shares one refresh between parallel calls when the token expires in %d s', async lifespan => {
    signIn(jwt('old', lifespan));
    const fresh = jwt('fresh', 300);
    refreshReturns(fresh);

    const tokens = await Promise.all([
      service.getValidToken(), service.getValidToken(), service.getValidToken(),
    ]);

    expect(tokens).toEqual([fresh, fresh, fresh]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('sends the user to log in when Keycloak rejects the refresh', async () => {
    signIn(jwt('old', -60));
    fetchMock.mockResolvedValue(new Response('{"error":"invalid_grant"}', { status: 400 }));

    await expect(service.getValidToken()).rejects.toThrow();
    expect(login).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the network is down', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['Keycloak has a server error', () => Promise.resolve(new Response('', { status: 503 }))],
  ])('keeps the session when %s, and refreshes on the next call', async (_, response) => {
    signIn(jwt('old', -60));
    fetchMock.mockImplementationOnce(response);

    await expect(service.getValidToken()).rejects.toThrow();
    expect(login).not.toHaveBeenCalled();

    const fresh = jwt('fresh', 300);
    refreshReturns(fresh);
    expect(await service.getValidToken()).toBe(fresh);
  });

  it('uses the current token if a refresh fails before it has expired', async () => {
    const token = jwt('current', 10);
    signIn(token);
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

    expect(await service.getValidToken()).toBe(token);
    expect(login).not.toHaveBeenCalled();
  });
});
