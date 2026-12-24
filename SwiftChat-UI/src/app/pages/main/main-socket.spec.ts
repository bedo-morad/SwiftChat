import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { ChatService } from '../../services/services/chat.service';
import { MessageService } from '../../services/services/message.service';
import { UserService } from '../../services/services/user.service';
import { KeycloakService } from '../../utils/keycloak/keycloak-service';
import { ToastService } from '../../utils/toast/toast-service';
import { Main } from './main';

/** Stands in for the SockJS socket, so the real stompjs client runs on top of it. */
const { sockets, FakeSocket } = vi.hoisted(() => {
  const sockets: any[] = [];
  class FakeSocket {
    sent: string[] = [];
    onopen?: () => void;
    onclose?: () => void;
    onmessage?: (event: { data: string }) => void;
    constructor() {
      sockets.push(this);
    }
    send(frame: string): void {
      this.sent.push(frame);
    }
    close(): void {
      this.onclose?.();
    }
  }
  return { sockets, FakeSocket };
});
vi.mock('sockjs-client', () => ({ default: FakeSocket }));

describe('Main WebSocket', () => {
  const getValidToken = vi.fn();
  const getChats = vi.fn(() => of([]));
  let fixture: ReturnType<typeof TestBed.createComponent<Main>>;

  beforeEach(async () => {
    vi.useFakeTimers();
    sockets.length = 0;
    getChats.mockClear();
    getValidToken.mockReset().mockResolvedValue('token-1');
    TestBed.configureTestingModule({
      providers: [
        { provide: ChatService, useValue: { getChatsByRecipientId: getChats } },
        { provide: MessageService, useValue: {} },
        { provide: UserService, useValue: {} },
        { provide: ToastService, useValue: {} },
        { provide: KeycloakService, useValue: { keycloak: { tokenParsed: { sub: 'ada' } }, userId: 'ada', getValidToken } },
      ],
    });
    fixture = TestBed.createComponent(Main);
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function connect(socket: any): void {
    socket.onopen();
    socket.onmessage({ data: 'CONNECTED\nversion:1.1\nheart-beat:0,0\n\n\0' });
  }

  it('reconnects with a fresh token and reloads what it missed', async () => {
    connect(sockets[0]);
    expect(sockets[0].sent[0]).toContain('Authorization:Bearer token-1');
    expect(sockets[0].sent[1]).toContain('destination:/user/ada/chat');
    expect(getChats).toHaveBeenCalledTimes(1);

    getValidToken.mockResolvedValue('token-2');
    sockets[0].close();
    await vi.advanceTimersByTimeAsync(5000);

    expect(sockets.length).toBe(2);
    connect(sockets[1]);
    expect(sockets[1].sent[0]).toContain('Authorization:Bearer token-2');
    expect(getChats).toHaveBeenCalledTimes(2);
  });

  it('opens one new connection when an ERROR frame is followed by a close', async () => {
    connect(sockets[0]);
    sockets[0].onmessage({ data: 'ERROR\nmessage:denied\n\n\0' });
    sockets[0].close();
    await vi.advanceTimersByTimeAsync(5000);
    expect(sockets.length).toBe(2);
  });

  it('keeps trying while the token cannot be refreshed', async () => {
    connect(sockets[0]);
    getValidToken.mockRejectedValueOnce(new Error('offline'));
    sockets[0].close();
    await vi.advanceTimersByTimeAsync(5000);
    expect(sockets.length).toBe(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(sockets.length).toBe(2);
  });

  it('does not reconnect after the page is closed', async () => {
    connect(sockets[0]);
    fixture.destroy();
    await vi.advanceTimersByTimeAsync(60000);
    expect(sockets.length).toBe(1);
  });

  it('writes neither the token nor messages to the console', () => {
    const log = vi.spyOn(console, 'log');
    connect(sockets[0]);
    const body = JSON.stringify({ type: 'MESSAGE', chatId: 'chat-1', content: 'secret' });
    sockets[0].onmessage({ data: `MESSAGE\nsubscription:sub-0\nmessage-id:1\n\n${body}\0` });

    expect((fixture.componentInstance.chats()[0]).lastMessage).toBe('secret');
    expect(log).not.toHaveBeenCalled();
  });
});
