import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { KeycloakService } from '../keycloak/keycloak-service';
import { keycloakHttpInterceptor } from './keycloak-http-interceptor';

const API_URL = 'http://localhost:8080/api/v1/chats';

describe('keycloakHttpInterceptor', () => {
  const keycloakService = { getValidToken: vi.fn() };
  let http: HttpClient;
  let backend: HttpTestingController;

  beforeEach(() => {
    keycloakService.getValidToken.mockReset().mockResolvedValue('fresh-token');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([keycloakHttpInterceptor])),
        provideHttpClientTesting(),
        { provide: KeycloakService, useValue: keycloakService },
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('adds the token to API requests and keeps their headers', async () => {
    http.get(API_URL, { headers: { Accept: 'application/json', 'X-Trace': '1' } }).subscribe();
    await Promise.resolve();

    const { headers } = backend.expectOne(API_URL).request;
    expect(headers.get('Authorization')).toBe('Bearer fresh-token');
    expect(headers.get('Accept')).toBe('application/json');
    expect(headers.get('X-Trace')).toBe('1');
  });

  it.each([
    'https://example.com/data',
    'http://localhost:8081/data',
    'http://localhost:8080@example.com/data',
    '/assets/data.json',
  ])('does not send the token to %s', url => {
    http.get(url).subscribe();

    expect(backend.expectOne(url).request.headers.has('Authorization')).toBe(false);
    expect(keycloakService.getValidToken).not.toHaveBeenCalled();
  });

  it('fails the request without sending it when there is no valid token', async () => {
    const failure = new Error('offline');
    keycloakService.getValidToken.mockRejectedValue(failure);
    const onError = vi.fn();
    http.get(API_URL).subscribe({ error: onError });

    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(failure));
    backend.expectNone(API_URL);
  });
});
