import { TestBed } from '@angular/core/testing';
import { config, of, Subject, throwError } from 'rxjs';

import { stubChatApi, stubKeycloak, stubMessageApi } from '../../pages/main/api-stubs.testing';
import { ADA, ALAN, Incoming, ME, mine, theirs } from '../../pages/main/test-data.testing';
import { ChatFavoriteResponse } from '../../services/models/chat-favorite-response';
import { ChatResponse } from '../../services/models/chat-response';
import { MessageResponse } from '../../services/models/message-response';
import { ChatService } from '../../services/services/chat.service';
import { MessageService } from '../../services/services/message.service';
import { KeycloakService } from '../../utils/keycloak/keycloak-service';
import { ToastService } from '../../utils/toast/toast-service';
import { ChatSocket } from '../chat-socket';
import { ChatStore } from './chat-store';

/** Races, rollbacks and cleanup. What a user sees is covered by the specs of the main page. */
describe('ChatStore', () => {
  const KATHERINE: ChatResponse = { id: 'chat-3', name: 'Katherine Johnson', senderId: ME, recipientId: 'katherine' };

  let store: ChatStore;
  let chatApi: ReturnType<typeof stubChatApi>;
  let messageApi: ReturnType<typeof stubMessageApi>;
  let events: Subject<object>;
  let reconnected: Subject<void>;
  const toast = vi.fn<ToastService['error']>();

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2026, 0, 2, 12, 0) });
    chatApi = stubChatApi([ADA, ALAN]);
    messageApi = stubMessageApi({ 'chat-1': [mine(1), theirs(2), mine(3)], 'chat-2': [theirs(21)] });
    events = new Subject();
    reconnected = new Subject();
    toast.mockReset();
    URL.createObjectURL = vi.fn(() => 'blob:1');
    URL.revokeObjectURL = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        ChatStore,
        { provide: ChatSocket, useValue: { events, reconnected, connect: () => {} } },
        { provide: ChatService, useValue: chatApi },
        { provide: MessageService, useValue: messageApi },
        { provide: KeycloakService, useValue: stubKeycloak(ME) },
        { provide: ToastService, useValue: { error: toast } },
      ],
    });
    store = TestBed.inject(ChatStore);
    store.start();
  });

  // Spec files share loaded modules. The next one may mock the socket that ChatSocket has loaded here.
  afterAll(() => { vi.resetModules(); });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** Destroys the store, as closing the page does. */
  const destroy = () => TestBed.resetTestingModule();
  const receive = (event: Incoming) =>
    events.next({ senderId: 'ada', recipientId: ME, chatName: 'Ada Lovelace', ...event });
  const receiveText = (messageId: number, chatId = 'chat-1') =>
    receive({ type: 'MESSAGE', messageType: 'TEXT', chatId, messageId, content: `text ${messageId}` });

  /** Holds back the next answer to a request. */
  function hold<T>(request: { mockReturnValueOnce(answer: Subject<T>): unknown }): Subject<T> {
    const answer = new Subject<T>();
    request.mockReturnValueOnce(answer);
    return answer;
  }

  const ids = () => store.messages().map(message => message.id);
  const listed = (chatId: string) => store.chats().find(chat => chat.id === chatId);

  describe('while the chats are loading again', () => {
    let answer: Subject<ChatResponse[]>;

    beforeEach(() => {
      answer = hold(chatApi.getChatsByRecipientId);
      reconnected.next();
    });

    it('keeps a chat that was just started open, with its name, when the answer does not have it yet', () => {
      store.open(KATHERINE);
      answer.next([ADA, ALAN]);
      expect(store.openChat()).toMatchObject(KATHERINE);
      expect(store.chats().map(chat => chat.id)).toEqual(['chat-3', 'chat-1', 'chat-2']);

      // Later on, too: every chat change can load the list again.
      chatApi.getChatsByRecipientId.mockReturnValueOnce(of([ADA, ALAN]));
      reconnected.next();
      expect(store.openChat()).toMatchObject(KATHERINE);
    });

    it('lists that chat once when the answer has it', () => {
      store.open(KATHERINE);
      answer.next([{ ...KATHERINE, recipientOnline: true }, ADA, ALAN]);
      expect(store.chats()).toHaveLength(3);
      expect(store.openChat()).toMatchObject({ name: 'Katherine Johnson', recipientOnline: true });
    });

    it('keeps a chat that someone else started meanwhile', () => {
      receiveText(31, 'chat-3');
      answer.next([ADA, ALAN]);
      expect(listed('chat-3')).toMatchObject({ lastMessage: 'text 31', unreadCount: 1 });
    });

    it('drops a chat that is gone from the server', () => {
      store.open(ADA);
      answer.next([ADA]);
      expect(store.chats()).toHaveLength(1);
    });

    it('keeps pins and stars that changed meanwhile, also in chats that are not open', () => {
      store.open(ALAN);
      store.toggleFavorite();
      receive({ type: 'PIN', chatId: 'chat-1', messageId: 2, pinnedMessageId: 2 });
      answer.next([{ ...ADA, pinnedMessageId: 1 }, ALAN]);
      expect(listed('chat-1')?.pinnedMessageId).toBe(2);
      expect(listed('chat-2')?.favoritedAt).toBe('2026-01-02T10:00:00');
    });

    it('takes the answer for pins that did not change', () => {
      store.open(ADA);
      answer.next([{ ...ADA, pinnedMessageId: 1 }, ALAN]);
      expect(store.pinnedMessage()?.id).toBe(1);
    });
  });

  describe('when a chat is left and opened again', () => {
    it('keeps what arrived since, whichever answer comes first', () => {
      const first = hold(messageApi.getMessagesByChatId);
      store.open(ADA);
      receiveText(4);
      store.open(ALAN);
      const second = hold(messageApi.getMessagesByChatId);
      store.open(ADA);
      receiveText(5);

      second.next([mine(1), theirs(2), mine(3), theirs(4)]);
      first.next([mine(1), theirs(2), mine(3)]);
      expect(ids()).toEqual(expect.arrayContaining([1, 2, 3, 4, 5]));
      expect(ids()).toHaveLength(5);
    });

    it('does not show the answer for the old chat in the new one', () => {
      const slow = hold(messageApi.getMessagesByChatId);
      store.open(ADA);
      store.open(ALAN);
      slow.next([mine(1)]);
      expect(ids()).toEqual([21]);
      store.close();
      slow.next([mine(1)]);
      expect(ids()).toEqual([]);
    });
  });

  describe('a load that fails', () => {
    const failure = () => throwError(() => new Error('fail'));

    it('is not reported when a live event caused it, because the next one repeats it', () => {
      const unhandled = vi.fn();
      config.onUnhandledError = unhandled;
      store.open(ADA);
      chatApi.getChatsByRecipientId.mockReturnValueOnce(failure());
      receive({ type: 'DELETED', chatId: 'chat-2', messageId: 99 });
      messageApi.getMessagesByChatId.mockReturnValueOnce(failure());
      receive({ type: 'EDIT', messageType: 'TEXT', chatId: 'chat-1', messageId: 98, content: 'new', editedAt: '' });
      vi.runAllTimers();
      config.onUnhandledError = null;

      expect(toast).not.toHaveBeenCalled();
      expect(unhandled).not.toHaveBeenCalled();
      expect(store.chats()).toHaveLength(2);
      expect(ids()).toEqual([1, 2, 3]);
    });

    it('is not reported for the messages of a chat that was left meanwhile', () => {
      const slow = hold(messageApi.getMessagesByChatId);
      store.open(ADA);
      store.open(ALAN);
      slow.error(new Error('fail'));
      expect(toast).not.toHaveBeenCalled();
    });
  });

  describe('a favorite that fails', () => {
    it('is taken back in its own chat after another one was opened', () => {
      const answer = hold<ChatFavoriteResponse>(chatApi.setFavorite);
      store.open(ADA);
      store.toggleFavorite();
      expect(listed('chat-1')?.favoritedAt).toBeTruthy();
      store.open(ALAN);
      answer.error(new Error('fail'));
      expect(listed('chat-1')?.favoritedAt).toBeFalsy();
      expect(store.favoritePending()).toBe(false);
    });

    it('leaves a newer value from the server alone', () => {
      const answer = hold<ChatFavoriteResponse>(chatApi.setFavorite);
      store.open(ADA);
      store.toggleFavorite();
      chatApi.getChatsByRecipientId.mockReturnValueOnce(of([{ ...ADA, favoritedAt: '2026-01-02T11:00:00' }]));
      reconnected.next();
      answer.error(new Error('fail'));
      expect(store.openChat()?.favoritedAt).toBe('2026-01-02T11:00:00');
    });
  });

  describe('a delete that fails', () => {
    let answer: Subject<void>;
    const fail = (status = 500) => answer.error({ status });

    beforeEach(() => {
      store.open(ADA);
      receive({ type: 'PIN', chatId: 'chat-1', messageId: 3, pinnedMessageId: 3 });
      answer = hold(messageApi.deleteMessage);
      store.deleteMessage(3);
      expect(store.pinnedMessage()).toBeUndefined();
    });

    it('puts the pin back in a chat that was left meanwhile', () => {
      store.open(ALAN);
      fail();
      expect(ids()).toEqual([21]);
      expect(listed('chat-1')?.pinnedMessageId).toBe(3);
    });

    it('keeps a message that was pinned meanwhile', () => {
      receive({ type: 'PIN', chatId: 'chat-1', messageId: 2, pinnedMessageId: 2 });
      fail();
      expect(ids()).toEqual([1, 2, 3]);
      expect(store.pinnedMessage()?.id).toBe(2);
    });

    it('puts the message back once when its chat was left and opened again', () => {
      store.open(ALAN);
      store.open(ADA);
      expect(ids()).toEqual([1, 2]);
      fail();
      expect(ids()).toEqual([1, 2, 3]);
    });

    it('stays deleted when an event confirms it before the request fails', () => {
      receive({ type: 'DELETED', chatId: 'chat-1', messageId: 3 });
      fail();
      reconnected.next();
      expect(ids()).toEqual([1, 2]);
      expect(toast).not.toHaveBeenCalled();
    });

    it('stays deleted after a 404, also when an older list still has it', () => {
      fail(404);
      reconnected.next();
      expect(ids()).toEqual([1, 2]);
    });

    it('puts several messages back in their order', () => {
      const other = hold(messageApi.deleteMessage);
      store.deleteMessage(1);
      fail();
      other.error({ status: 500 });
      expect(ids()).toEqual([1, 2, 3]);
    });
  });

  describe('marking messages as seen', () => {
    const show = (visible: boolean) => {
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(visible ? 'visible' : 'hidden');
      document.dispatchEvent(new Event('visibilitychange'));
    };
    const marked = () => messageApi.setMessagesToSeen.mock.calls.map(([{ chatId }]) => chatId);

    it('waits for a hidden tab, also when a chat is opened or reloaded in it', () => {
      show(false);
      store.open(ADA);
      reconnected.next();
      expect(marked()).toEqual([]);
      show(true);
      expect(marked()).toEqual(['chat-1']);
    });

    it('is tried again when the user comes back after it failed', () => {
      messageApi.setMessagesToSeen.mockReturnValueOnce(throwError(() => new Error('fail')));
      store.open(ADA);
      show(true);
      expect(marked()).toEqual(['chat-1', 'chat-1']);
      show(true);
      expect(marked()).toHaveLength(2);
    });

    it('is not tried again for a chat that was left, nor after the store is destroyed', () => {
      const answer = hold<void>(messageApi.setMessagesToSeen);
      store.open(ADA);
      store.open(ALAN);
      answer.error(new Error('fail'));
      show(true);
      expect(marked()).toEqual(['chat-1', 'chat-2']);

      show(false);
      receiveText(22, 'chat-2');
      destroy();
      show(true);
      expect(marked()).toHaveLength(2);
    });
  });

  it('does not put an edited text in the preview when a newer message arrived while saving', () => {
    store.open(ADA);
    const answer = hold<MessageResponse>(messageApi.editMessage);
    store.editMessage(3, 'edited');
    receiveText(4);
    answer.next({ id: 3, content: 'edited', editedAt: '2026-01-02T11:00:00' });
    expect(store.messages()[2].content).toBe('edited');
    expect(store.openChat()?.lastMessage).toBe('text 4');
  });

  it('reports a text that could not be sent, and adds nothing', async () => {
    store.open(ADA);
    messageApi.saveMessage.mockReturnValueOnce(throwError(() => new Error('fail')));
    expect(await store.sendText('hello')).toBe(false);
    expect(ids()).toEqual([1, 2, 3]);
    expect(await store.sendText('hello')).toBe(true);
    expect(ids()).toEqual([1, 2, 3, 77]);
  });

  it('plays a sent voice message from its recording, also when a reload listed it before the answer', () => {
    store.open(ADA);
    const answer = hold<MessageResponse>(messageApi.uploadMessage);
    store.sendVoice(store.openChat()!, new Blob(['audio']));
    const voice = mine(78, 'Voice message', { type: 'AUDIO' });
    messageApi.getMessagesByChatId.mockReturnValueOnce(of([voice]));
    reconnected.next();
    answer.next({ id: 78 });
    expect(ids().filter(id => id === 78)).toHaveLength(1);
    expect(store.localAudioUrl(store.messages().at(-1)!)).toBe('blob:1');
  });

  describe('after it is destroyed', () => {
    it('ignores answers to loads', () => {
      const chats = hold(chatApi.getChatsByRecipientId);
      const messages = hold(messageApi.getMessagesByChatId);
      store.open(ADA);
      reconnected.next();
      destroy();
      expect(chats.observed || messages.observed).toBe(false);
    });

    it('finishes what the user did without requests, object URLs, timers or errors', async () => {
      store.open(ADA);
      const upload = hold<MessageResponse>(messageApi.uploadMessage);
      const text = hold<MessageResponse>(messageApi.saveMessage);
      const deletion = hold(messageApi.deleteMessage);
      const edit = hold<MessageResponse>(messageApi.editMessage);
      store.sendVoice(store.openChat()!, new Blob(['audio']));
      const sent = store.sendText('hello');
      store.deleteMessage(1);
      store.editMessage(3, 'edited');
      destroy();
      chatApi.getChatsByRecipientId.mockClear();

      upload.next({ id: 78 });
      text.next({ id: 77 });
      deletion.next();
      edit.next({ id: 3, content: 'edited' });
      receiveText(9, 'chat-9');
      reconnected.next();
      await sent;

      expect(URL.createObjectURL).not.toHaveBeenCalled();
      expect(chatApi.getChatsByRecipientId).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
      expect(toast).not.toHaveBeenCalled();
    });

    it('has released every local recording', () => {
      store.open(ADA);
      store.sendVoice(store.openChat()!, new Blob(['audio']));
      expect(URL.createObjectURL).toHaveBeenCalledOnce();
      destroy();
      expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:1');
    });
  });
});
