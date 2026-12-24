import { TestBed } from '@angular/core/testing';
import SockJS from 'sockjs-client';
import { Observable, of, Subject } from 'rxjs';

import { FakeSocket } from '../../chat/fake-socket.testing';
import { ChatResponse } from '../../services/models/chat-response';
import { MessageResponse } from '../../services/models/message-response';
import { ChatService } from '../../services/services/chat.service';
import { MessageService } from '../../services/services/message.service';
import { UserService } from '../../services/services/user.service';
import { KeycloakService } from '../../utils/keycloak/keycloak-service';
import { ToastService } from '../../utils/toast/toast-service';
import { Main } from './main';

vi.mock('sockjs-client', () => ({ default: vi.fn() }));

const sockets = FakeSocket.opened;

describe('Main WebSocket', () => {
  const getValidToken = vi.fn();
  const getChats = vi.fn((): Observable<ChatResponse[]> => of([]));
  const getMessages = vi.fn((): Observable<MessageResponse[]> => of([]));
  const uploadMessage = vi.fn();
  let fixture: ReturnType<typeof TestBed.createComponent<Main>>;

  beforeEach(async () => {
    vi.useFakeTimers();
    sockets.length = 0;
    vi.mocked(SockJS).mockImplementation(function (url: string) {
      return new FakeSocket(url) as unknown as WebSocket;
    });
    getChats.mockReset().mockReturnValue(of([]));
    getMessages.mockReset().mockReturnValue(of([]));
    getValidToken.mockReset().mockResolvedValue('token-1');
    TestBed.configureTestingModule({
      providers: [
        { provide: ChatService, useValue: { getChatsByRecipientId: getChats } },
        {
          provide: MessageService,
          useValue: { getMessagesByChatId: getMessages, setMessagesToSeen: () => of(undefined), uploadMessage },
        },
        { provide: UserService, useValue: { getAllUsersExceptSelf: () => of([]) } },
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

  it('reconnects with a fresh token and reloads what it missed', async () => {
    sockets[0].accept();
    expect(sockets[0].sent[0]).toContain('Authorization:Bearer token-1');
    expect(sockets[0].sent[1]).toContain('destination:/user/ada/chat');
    expect(getChats).toHaveBeenCalledTimes(1);

    getValidToken.mockResolvedValue('token-2');
    sockets[0].drop();
    await vi.advanceTimersByTimeAsync(5000);

    expect(sockets.length).toBe(2);
    sockets[1].accept();
    expect(sockets[1].sent[0]).toContain('Authorization:Bearer token-2');
    expect(getChats).toHaveBeenCalledTimes(2);
  });

  it('does not reconnect after the page is closed', async () => {
    sockets[0].accept();
    fixture.destroy();
    await vi.advanceTimersByTimeAsync(60000);
    expect(sockets.length).toBe(1);
  });

  it('writes neither the token nor messages to the console', () => {
    const log = vi.spyOn(console, 'log');
    sockets[0].accept();
    const body = JSON.stringify({ type: 'MESSAGE', chatId: 'chat-1', content: 'secret' });
    sockets[0].notify(body);

    expect((fixture.componentInstance.chats()[0]).lastMessage).toBe('secret');
    expect(log).not.toHaveBeenCalled();
  });

  describe('typing signals', () => {
    const CHATS: ChatResponse[] = ['Cleo', 'Dora'].map((name, index) =>
      ({ id: `chat-${index + 1}`, name, senderId: 'ada', recipientId: name.toLowerCase(), unreadCount: 0 }));
    const page = () => fixture.nativeElement as HTMLElement;

    /** The chats that a typing signal was sent for, on any connection. */
    const signals = () => sockets.flatMap(socket => socket.sent)
      .filter(frame => frame.includes('destination:/app/typing'))
      .map(frame => JSON.parse(frame.slice(frame.indexOf('{'), -1)).chatId);

    function openChat(name: string): void {
      Array.from(page().querySelectorAll<HTMLElement>('.conversation-row'))
        .find(row => row.textContent!.includes(name))!.click();
      fixture.detectChanges();
    }

    function type(text: string): void {
      const input = page().querySelector<HTMLInputElement>('.message-input')!;
      input.value = text;
      input.dispatchEvent(new Event('input'));
    }

    beforeEach(() => {
      fixture.componentInstance.chats.set(CHATS);
      fixture.detectChanges();
      openChat('Cleo');
    });

    it('are sent at most every 2 seconds', async () => {
      sockets[0].accept();
      type('a');
      await vi.advanceTimersByTimeAsync(1999);
      type('ab');
      expect(signals()).toEqual(['chat-1']);
      await vi.advanceTimersByTimeAsync(1);
      type('abc');
      expect(signals()).toEqual(['chat-1', 'chat-1']);
    });

    it('are sent at once after switching chats', () => {
      sockets[0].accept();
      type('a');
      openChat('Dora');
      type('b');
      openChat('Cleo');
      type('c');
      expect(signals()).toEqual(['chat-1', 'chat-2', 'chat-1']);
    });

    it('do not count towards the limit when they could not be sent', () => {
      type('a');
      sockets[0].accept();
      type('ab');
      expect(signals()).toEqual(['chat-1']);
    });
  });

  describe('with an open chat', () => {
    const CHAT: ChatResponse = { id: 'chat-1', name: 'Cleo', senderId: 'ada', recipientId: 'cleo', unreadCount: 0 };
    const text = (id: number, content = `text ${id}`): MessageResponse =>
      ({ id, content, type: 'TEXT', state: 'SENT', senderId: 'cleo', recipientId: 'ada' });
    let answer: Subject<MessageResponse[]>;

    function open(messages: MessageResponse[]): void {
      getMessages.mockReturnValueOnce(of(messages));
      (fixture.componentInstance as any).chatSelected(CHAT);
      sockets[0].accept();
    }

    /** Drops the connection and leaves the message list request of the reload running. */
    async function reconnect(chat: ChatResponse = CHAT): Promise<void> {
      answer = new Subject();
      getMessages.mockReturnValueOnce(answer);
      getChats.mockReturnValueOnce(of([chat]));
      sockets[0].drop();
      await vi.advanceTimersByTimeAsync(5000);
      sockets[1].accept();
    }

    function notify(notification: object): void {
      const body = JSON.stringify({ chatId: 'chat-1', senderId: 'cleo', recipientId: 'ada', messageType: 'TEXT', ...notification });
      sockets[1].notify(body);
    }

    const shown = () => fixture.componentInstance.chatMessages().map(message => message.content);

    it('keeps a message received while the reload runs, and lists it once', async () => {
      open([text(1)]);
      await reconnect();
      notify({ type: 'MESSAGE', messageId: 3, content: 'text 3' });
      answer.next([text(1), text(2)]);
      expect(shown()).toEqual(['text 1', 'text 2', 'text 3']);

      notify({ type: 'MESSAGE', messageId: 2, content: 'text 2' });
      expect(shown()).toEqual(['text 1', 'text 2', 'text 3']);
    });

    it('does not bring back a deleted message, even one it had not loaded yet', async () => {
      open([text(1), text(2)]);
      await reconnect();
      notify({ type: 'DELETED', messageId: 1 });
      notify({ type: 'DELETED', messageId: 3 });
      answer.next([text(1), text(2), text(3)]);
      expect(shown()).toEqual(['text 2']);
    });

    it('reloads again when a message it had not loaded yet is edited', async () => {
      open([]);
      await reconnect();
      getMessages.mockReturnValueOnce(of([{ ...text(1, 'new'), editedAt: '2026-01-01T10:00:00' }]));
      notify({ type: 'EDIT', messageId: 1, content: 'new' });
      answer.next([text(1, 'old')]);
      expect(shown()).toEqual(['new']);
    });

    it('ignores the answer when no chat or another chat is open by then', async () => {
      open([text(1)]);
      await reconnect();
      fixture.componentInstance.selectedChat.set({});
      fixture.componentInstance.chatMessages.set([]);
      answer.next([text(1), text(2)]);
      expect(shown()).toEqual([]);
    });

    it('keeps the local audio of a voice message just sent, even when it was seen meanwhile', async () => {
      const main = fixture.componentInstance as any;
      URL.createObjectURL = vi.fn(() => 'blob:voice');
      URL.revokeObjectURL = vi.fn();
      open([]);
      uploadMessage.mockReturnValue(of({ id: 5 }));
      main.uploadRecordedVoice(new Blob(['voice']), 'chat-1');
      await reconnect();
      const sent = main.chatMessages()[0];
      answer.next([{ ...sent, createdAt: '2026-01-01T10:00:00', state: 'SEEN' }]);
      expect(main.chatMessages()[0].state).toBe('SEEN');
      expect(main.localAudioUrl(main.chatMessages()[0])).toBe('blob:voice');
    });

    it('applies a pin changed while offline and shows no unread badge', async () => {
      open([text(1)]);
      await reconnect({ ...CHAT, pinnedMessageId: 1, unreadCount: 2 });
      expect(fixture.componentInstance.pinnedMessageId()).toBe(1);
      expect(fixture.componentInstance.chats()[0].unreadCount).toBe(0);
    });

    describe('while the chat list is still reloading', () => {
      let chats: Subject<ChatResponse[]>;

      beforeEach(async () => {
        fixture.componentInstance.chats.set([CHAT]);
        sockets[0].accept();
        chats = new Subject();
        getChats.mockReturnValueOnce(chats);
        sockets[0].drop();
        await vi.advanceTimersByTimeAsync(5000);
        sockets[1].accept();
        (fixture.componentInstance as any).chatSelected(CHAT);
      });

      it('shows a pin missed while offline in a chat opened meanwhile', () => {
        chats.next([{ ...CHAT, pinnedMessageId: 1 }]);
        expect(fixture.componentInstance.pinnedMessageId()).toBe(1);
      });

      it('keeps a pin that changed meanwhile', () => {
        notify({ type: 'PIN', messageId: 2, pinnedMessageId: 2 });
        chats.next([{ ...CHAT, pinnedMessageId: 1 }]);
        expect(fixture.componentInstance.pinnedMessageId()).toBe(2);
        expect(fixture.componentInstance.chats()[0].pinnedMessageId).toBe(2);
      });
    });

    it('reloads again when an edit arrives, whichever answer comes last', async () => {
      open([]);
      await reconnect();
      const second = new Subject<MessageResponse[]>();
      getMessages.mockReturnValueOnce(second);
      notify({ type: 'EDIT', messageId: 1, content: 'new' });
      answer.next([text(1, 'old')]);
      second.next([{ ...text(1, 'new'), editedAt: '2026-01-01T10:00:00' }]);
      expect(shown()).toEqual(['new']);
    });

    it('keeps the unread badge of a chat that is not open', async () => {
      open([text(1)]);
      fixture.componentInstance.selectedChat.set({});
      await reconnect({ ...CHAT, pinnedMessageId: 1, unreadCount: 2 });
      expect(fixture.componentInstance.pinnedMessageId()).toBeNull();
      expect(fixture.componentInstance.chats()[0].unreadCount).toBe(2);
    });
  });
});
