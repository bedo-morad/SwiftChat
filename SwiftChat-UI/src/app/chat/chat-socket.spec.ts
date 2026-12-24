import { TestBed } from '@angular/core/testing';
import SockJS from 'sockjs-client';

import { KeycloakService } from '../utils/keycloak/keycloak-service';
import { ChatEvent } from './chat-event';
import { ChatSocket } from './chat-socket';
import { FakeSocket } from './fake-socket.testing';

vi.mock('sockjs-client', () => ({ default: vi.fn() }));

const sockets = FakeSocket.opened;

describe('ChatSocket', () => {
  const getValidToken = vi.fn<() => Promise<string>>();
  const keycloak: { tokenParsed?: { sub: string } } = {};
  let socket: ChatSocket;
  let events: ChatEvent[];
  let reconnects: number;

  beforeEach(() => {
    vi.useFakeTimers();
    sockets.length = 0;
    vi.mocked(SockJS).mockImplementation(function (url: string) {
      return new FakeSocket(url) as unknown as WebSocket;
    });
    keycloak.tokenParsed = { sub: 'ada' };
    getValidToken.mockReset().mockResolvedValue('token-1');
    TestBed.configureTestingModule({
      providers: [
        ChatSocket,
        { provide: KeycloakService, useValue: { keycloak, getValidToken } },
      ],
    });
    socket = TestBed.inject(ChatSocket);
    events = [];
    reconnects = 0;
    socket.events.subscribe((event) => events.push(event));
    socket.reconnected.subscribe(() => reconnects++);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  /** Destroys the service, as closing the page does. */
  const destroy = () => TestBed.resetTestingModule();

  async function start(): Promise<void> {
    socket.connect();
    await wait(0);
  }

  async function expectNothingMore(socketCount: number): Promise<void> {
    await wait(60000);
    expect(sockets.length).toBe(socketCount);
    expect(vi.getTimerCount()).toBe(0);
  }

  it('sends the token and subscribes to the events of the user', async () => {
    await start();
    sockets[0].accept();
    expect(sockets[0].url).toBe('http://localhost:8080/ws');
    expect(sockets[0].sent[0]).toMatch(/^CONNECT\n/);
    expect(sockets[0].sent[0]).toContain('Authorization:Bearer token-1');
    expect(sockets[0].sent[1]).toMatch(/^SUBSCRIBE\n/);
    expect(sockets[0].sent[1]).toContain('destination:/user/ada/chat');

    const event = { type: 'SEEN', chatId: 'chat-1', senderId: 'cleo', recipientId: 'ada' };
    sockets[0].notify(JSON.stringify(event));
    expect(events).toEqual([event]);
  });

  it('does not connect without a user ID', async () => {
    keycloak.tokenParsed = undefined;
    await start();
    expect(getValidToken).not.toHaveBeenCalled();
    await expectNothingMore(0);
  });

  it('reconnects 5 seconds after every drop, with a fresh token and subscription', async () => {
    await start();
    sockets[0].accept();
    for (const attempt of [1, 2]) {
      getValidToken.mockResolvedValue(`fresh-${attempt}`);
      sockets[attempt - 1].drop();
      await wait(4999);
      expect(sockets.length).toBe(attempt);
      await wait(1);
      expect(sockets.length).toBe(attempt + 1);
      sockets[attempt].accept();
      expect(sockets[attempt].sent[0]).toContain(`Authorization:Bearer fresh-${attempt}`);
      expect(sockets[attempt].sent[1]).toContain('destination:/user/ada/chat');
      expect(reconnects).toBe(attempt);
    }
  });

  it('does not report the first connection as a reconnect', async () => {
    await start();
    sockets[0].accept();
    await wait(60000);
    expect(reconnects).toBe(0);
  });

  it('reports a reconnect when the first attempts failed', async () => {
    getValidToken.mockRejectedValueOnce(new Error('offline'));
    await start();
    await wait(5000);
    sockets[0].drop();
    await wait(5000);
    expect(reconnects).toBe(0);
    sockets[1].accept();
    expect(reconnects).toBe(1);
  });

  it('reports a reconnect when only the first token failed', async () => {
    getValidToken.mockRejectedValueOnce(new Error('offline'));
    await start();
    await wait(5000);
    sockets[0].accept();
    expect(reconnects).toBe(1);
  });

  it('opens one new connection when an ERROR frame is followed by a close', async () => {
    await start();
    sockets[0].accept();
    sockets[0].receive('ERROR\nmessage:denied\n\n');
    sockets[0].drop();
    await wait(5000);
    expect(sockets.length).toBe(2);
    await expectNothingMore(2);
  });

  it('also reconnects when the server leaves the socket open after an ERROR frame', async () => {
    await start();
    sockets[0].accept();
    sockets[0].receive('ERROR\nmessage:denied\n\n');
    await wait(5000);
    expect(sockets.length).toBe(2);
    expect(sockets[0].readyState).toBe(3);
  });

  it('keeps trying every 5 seconds while the token cannot be refreshed', async () => {
    await start();
    sockets[0].accept();
    getValidToken.mockRejectedValue(new Error('offline'));
    sockets[0].drop();
    await wait(15000);
    expect(getValidToken).toHaveBeenCalledTimes(4);
    expect(sockets.length).toBe(1);

    getValidToken.mockResolvedValue('token-2');
    await wait(5000);
    expect(sockets.length).toBe(2);
    sockets[1].accept();
    expect(sockets[1].sent[0]).toContain('Authorization:Bearer token-2');
    expect(reconnects).toBe(1);
  });

  it('keeps delivering events after a subscriber throws, and reports the error', async () => {
    const seen: ChatEvent['type'][] = [];
    socket.events.subscribe(({ type }) => {
      seen.push(type);
      if (type === 'TYPING') {
        throw new Error('broken subscriber');
      }
    });
    await start();
    sockets[0].accept();
    sockets[0].notify('{"type":"TYPING"}');
    // RxJS rethrows the error from a timer, where the browser reports it.
    expect(() => vi.advanceTimersByTime(0)).toThrow('broken subscriber');

    sockets[0].notify('{"type":"SEEN"}');
    expect(seen).toEqual(['TYPING', 'SEEN']);
  });

  it('sends a typing signal only while connected', async () => {
    expect(socket.sendTyping('chat-1')).toBe(false);
    await start();
    expect(socket.sendTyping('chat-1')).toBe(false);
    sockets[0].accept();
    expect(socket.sendTyping('chat-1')).toBe(true);
    expect(sockets[0].sent[2]).toMatch(/^SEND\n/);
    expect(sockets[0].sent[2]).toContain('destination:/app/typing');
    expect(sockets[0].sent[2]).toContain('\n\n{"chatId":"chat-1"}\0');

    sockets[0].drop();
    expect(socket.sendTyping('chat-1')).toBe(false);
    expect(sockets[0].sent.length).toBe(3);
  });

  it('writes neither the token nor messages to the console', async () => {
    const logs = (['log', 'debug', 'info', 'warn', 'error'] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => {}),
    );
    await start();
    sockets[0].accept();
    sockets[0].notify('{"type":"MESSAGE","content":"secret"}');
    sockets[0].notify('secret, but not JSON');
    sockets[0].notify('{"type":"MESSAGE","content":"secret again"}');
    sockets[0].receive('ERROR\nmessage:secret\n\nsecret');
    await wait(5000);

    expect(events.length).toBe(2);
    const written = logs.flatMap((log) => log.mock.calls).join('\n');
    expect(written).not.toMatch(/secret|token-1/);
  });

  describe('when destroyed', () => {
    it('closes an open connection at once and does not reconnect', async () => {
      await start();
      sockets[0].accept();
      destroy();
      expect(sockets[0].readyState).toBe(2);
      sockets[0].notify('{"type":"SEEN"}');
      expect(events).toEqual([]);
      await expectNothingMore(1);
    });

    it('closes a socket that is still connecting', async () => {
      await start();
      destroy();
      expect(sockets[0].readyState).toBe(2);
      await expectNothingMore(1);
    });

    it('cancels a reconnect that is waiting', async () => {
      await start();
      sockets[0].accept();
      sockets[0].drop();
      destroy();
      await expectNothingMore(1);
    });

    it('cancels a token retry that is waiting', async () => {
      getValidToken.mockRejectedValue(new Error('offline'));
      await start();
      destroy();
      await expectNothingMore(0);
      expect(getValidToken).toHaveBeenCalledTimes(1);
    });

    it.each(['succeeds', 'fails'])('opens nothing when a running token request then %s', async (outcome) => {
      let settle = () => {};
      getValidToken.mockReturnValue(
        new Promise((resolve, reject) => {
          settle = () => (outcome === 'succeeds' ? resolve('token') : reject(new Error('offline')));
        }),
      );
      await start();
      destroy();
      settle();
      await expectNothingMore(0);
      expect(getValidToken).toHaveBeenCalledTimes(1);
    });
  });
});
