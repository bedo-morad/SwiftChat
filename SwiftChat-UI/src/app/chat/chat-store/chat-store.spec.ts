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
import { messageKey } from './shown-message';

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

    it('keeps a star or a pin off that was set and removed meanwhile', () => {
      store.open(ADA);
      store.toggleFavorite();
      store.toggleFavorite();
      receive({ type: 'PIN', chatId: 'chat-1', messageId: 2, pinnedMessageId: 2 });
      receive({ type: 'UNPIN', chatId: 'chat-1', messageId: 2, pinnedMessageId: null });
      answer.next([{ ...ADA, favoritedAt: '2026-01-02T10:00:00', pinnedMessageId: 2 }, ALAN]);
      expect(store.openChat()?.favoritedAt).toBeFalsy();
      expect(store.openChat()?.pinnedMessageId).toBeFalsy();
    });

    it('keeps the preview of messages received and sent meanwhile', async () => {
      store.open(ADA);
      await store.sendText('on my way');
      receiveText(22, 'chat-2');
      answer.next([ADA, ALAN]);
      expect(listed('chat-1')).toMatchObject({ lastMessage: 'on my way', unreadCount: 0 });
      expect(new Date(listed('chat-1')!.lastMessageTime!)).toEqual(new Date());
      expect(listed('chat-2')?.lastMessage).toBe('text 22');
    });

    it('takes the answer for pins that did not change', () => {
      store.open(ADA);
      answer.next([{ ...ADA, pinnedMessageId: 1 }, ALAN]);
      expect(store.pinnedMessage()?.id).toBe(1);
    });
  });

  it('keeps the star as clicked while it is being saved, when the chats loaded since still have the old one', () => {
    store.open(ADA);
    const star = hold<ChatFavoriteResponse>(chatApi.setFavorite);
    store.toggleFavorite();
    reconnected.next();
    expect(store.openChat()?.favoritedAt).toBeTruthy();
    star.next({ favoritedAt: '2026-01-02T10:00:00' });

    const removal = hold<ChatFavoriteResponse>(chatApi.setFavorite);
    store.toggleFavorite();
    const chats = hold<ChatResponse[]>(chatApi.getChatsByRecipientId);
    reconnected.next();
    removal.next({ favoritedAt: null });
    chats.next([{ ...ADA, favoritedAt: '2026-01-02T10:00:00' }, ALAN]);
    expect(store.openChat()?.favoritedAt).toBeFalsy();
  });

  describe('unread messages, when the chats are loading', () => {
    let answer: Subject<ChatResponse[]>;
    const unread = (chat: ChatResponse, unreadCount: number) => ({ ...chat, unreadCount });

    beforeEach(() => {
      store.open(ADA);
      answer = hold(chatApi.getChatsByRecipientId);
      reconnected.next();
    });

    it('include one that arrives meanwhile and is not in the answer', () => {
      receiveText(22, 'chat-2');
      answer.next([ADA, unread(ALAN, 1)]);
      expect(listed('chat-2')).toMatchObject({ lastMessage: 'text 22', unreadCount: 2 });
    });

    it('include all that were missed, also when one arrives meanwhile and later loads fail', () => {
      receiveText(22, 'chat-2');
      chatApi.getChatsByRecipientId.mockReturnValue(throwError(() => new Error('fail')));
      answer.next([ADA, unread(ALAN, 52)]);
      expect(listed('chat-2')).toMatchObject({ lastMessage: 'text 22', unreadCount: 52 });
    });

    it('do not include those of a chat that is opened and left meanwhile', () => {
      store.open(ALAN);
      store.open(ADA);
      answer.next([ADA, unread(ALAN, 1)]);
      expect(listed('chat-2')?.unreadCount).toBe(0);
    });

    it('do not include one that arrived in the open chat, when that is left meanwhile', () => {
      receiveText(4);
      store.open(ALAN);
      answer.next([unread(ADA, 1), ALAN]);
      expect(listed('chat-1')).toMatchObject({ lastMessage: 'text 4', unreadCount: 0 });
    });
  });

  describe('when the chats are loaded again before the answer', () => {
    let older: Subject<ChatResponse[]>;

    beforeEach(() => {
      store.open(ADA);
      older = hold(chatApi.getChatsByRecipientId);
      reconnected.next();
    });

    it('ignores the older list', () => {
      chatApi.getChatsByRecipientId.mockReturnValueOnce(of([ADA, { ...ALAN, lastMessage: 'newer' }]));
      reconnected.next();
      older.next([ADA, { ...ALAN, lastMessage: 'older' }]);
      expect(listed('chat-2')?.lastMessage).toBe('newer');
    });

    it('says nothing when the older request fails after the newer one succeeded', () => {
      reconnected.next();
      older.error(new Error('fail'));
      expect(toast).not.toHaveBeenCalled();
    });

    it('says so once when a live event caused the newer request and that fails', () => {
      for (const messageId of [98, 99]) {
        chatApi.getChatsByRecipientId.mockReturnValueOnce(throwError(() => new Error('fail')));
        receive({ type: 'DELETED', chatId: 'chat-2', messageId });
      }
      expect(toast).toHaveBeenCalledExactlyOnceWith('Could not load new messages. Try again.');
    });

    it('keeps a star that is still being saved', () => {
      hold<ChatFavoriteResponse>(chatApi.setFavorite);
      store.toggleFavorite();
      reconnected.next();
      expect(store.openChat()?.favoritedAt).toBeTruthy();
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

    it('is taken back when the chats were loaded meanwhile', () => {
      const answer = hold<ChatFavoriteResponse>(chatApi.setFavorite);
      store.open(ADA);
      store.toggleFavorite();
      reconnected.next();
      answer.error(new Error('fail'));
      expect(store.openChat()?.favoritedAt).toBeFalsy();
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

  describe('the check mark', () => {
    const states = () => store.messages().map(({ state }) => state);

    it('of a received message is "sent" until the server knows that it was seen', () => {
      store.open(ADA);
      const answer = hold<void>(messageApi.setMessagesToSeen);
      receiveText(4);
      expect(store.messages().at(-1)?.state).toBe('SENT');
      answer.next();
      expect(states()).toEqual(['SENT', 'SEEN', 'SENT', 'SEEN']);
    });

    it('of a received message stays when the request fails', () => {
      messageApi.setMessagesToSeen.mockReturnValueOnce(throwError(() => new Error('fail')));
      store.open(ADA);
      expect(states()).toEqual(['SENT', 'SENT', 'SENT']);
    });

    it('of a received message is "seen" when the server read it just before it marked it', () => {
      const messages = hold<MessageResponse[]>(messageApi.getMessagesByChatId);
      store.open(ADA);
      messages.next([mine(1), theirs(2)]);
      expect(states()).toEqual(['SENT', 'SEEN']);
    });

    it('waits for the user when the message arrives in a hidden tab, also when an earlier request is answered then', () => {
      store.open(ADA);
      const answer = hold<void>(messageApi.setMessagesToSeen);
      receiveText(4);
      const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      receiveText(5);
      answer.next();
      expect(store.messages().at(-1)?.state).toBe('SENT');

      visibility.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      expect(states()).toEqual(['SENT', 'SEEN', 'SENT', 'SEEN', 'SEEN']);
    });

    it('of a sent message is "seen" only when the other person has seen it, which says nothing about theirs', () => {
      hold<void>(messageApi.setMessagesToSeen);
      store.open(ADA);
      expect(states()).toEqual(['SENT', 'SENT', 'SENT']);
      const [, received] = store.messages();
      receive({ type: 'SEEN', chatId: 'chat-1' });
      expect(states()).toEqual(['SEEN', 'SENT', 'SEEN']);
      expect(store.messages()[1]).toBe(received);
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
    expect(await store.sendText('hello')).toEqual(['hello']);
    expect(ids()).toEqual([1, 2, 3]);
    expect(await store.sendText('hello')).toEqual([]);
    expect(ids()).toEqual([1, 2, 3, 77]);
  });

  describe('several texts', () => {
    const requests = () => messageApi.saveMessage.mock.calls.map(([{ body }]) => body.content);

    it('are sent one after another in each chat, without waiting for other chats', async () => {
      const answers = [1, 2, 3].map(() => new Subject<MessageResponse>());
      const texts = ['ada 1', 'ada 2', 'alan 1'];
      messageApi.saveMessage.mockImplementation(({ body }) => answers[texts.indexOf(body.content!)]);
      const answer = async (text: string, id: number) => {
        answers[texts.indexOf(text)].next({ id });
        await vi.advanceTimersByTimeAsync(0);
      };
      store.open(ADA);
      void store.sendText('ada 1');
      void store.sendText('ada 2');
      store.open(ALAN);
      void store.sendText('alan 1');
      expect(requests()).toEqual(['ada 1', 'alan 1']);

      await answer('ada 1', 81);
      expect(requests()).toEqual(['ada 1', 'alan 1', 'ada 2']);
      await answer('ada 2', 82);
      await answer('alan 1', 83);
      expect(ids()).toEqual([21, 83]);
      expect(listed('chat-1')?.lastMessage).toBe('ada 2');
    });

    it('are not sent when one before them fails, but the next one is', async () => {
      store.open(ADA);
      const first = hold<MessageResponse>(messageApi.saveMessage);
      const sent = [store.sendText('one'), store.sendText('two')];
      first.error(new Error('fail'));
      expect(await Promise.all(sent)).toEqual([['one', 'two'], []]);
      expect(toast).toHaveBeenCalledOnce();
      expect(await store.sendText('three')).toEqual([]);
      expect(requests()).toEqual(['one', 'three']);
    });
  });

  describe('a text that is on its way', () => {
    const texts = () => store.messages().map(({ content }) => content);
    /** The text without an id, as long as it is on its way. */
    const pending = () => store.messages().filter(({ id }) => id == null).map(({ content }) => content);
    const keys = () => store.messages().map(messageKey);
    const answerWith = async (answer: Subject<MessageResponse>, id: number) => {
      answer.next({ id });
      await vi.advanceTimersByTimeAsync(0);
    };
    const loadsAgain = (...messages: MessageResponse[]) => {
      messageApi.getMessagesByChatId.mockReturnValueOnce(of(messages));
      reconnected.next();
    };
    let answer: Subject<MessageResponse>;

    beforeEach(() => {
      store.open(ADA);
      answer = hold<MessageResponse>(messageApi.saveMessage);
      void store.sendText('hello');
    });

    it('is shown at the end, and keeps its key when it is sent', async () => {
      expect(texts()).toEqual(['text 1', 'text 2', 'text 3', 'hello']);
      expect(pending()).toEqual(['hello']);
      expect(listed('chat-1')?.lastMessage).toBe('Hello');
      const before = keys();
      await answerWith(answer, 77);
      expect(ids()).toEqual([1, 2, 3, 77]);
      expect(keys()).toEqual(before);
      expect(listed('chat-1')?.lastMessage).toBe('hello');
    });

    it('has a key of its own, like each one waiting behind it', async () => {
      const second = hold<MessageResponse>(messageApi.saveMessage);
      void store.sendText('hello');
      expect(pending()).toEqual(['hello', 'hello']);
      const before = keys();
      expect(new Set(before).size).toBe(5);
      await answerWith(answer, 77);
      expect(pending()).toEqual(['hello']);
      await answerWith(second, 78);
      expect(keys()).toEqual(before);
      expect(ids()).toEqual([1, 2, 3, 77, 78]);
    });

    it('is there again after leaving the chat, but not in another one', async () => {
      store.open(ALAN);
      expect(texts()).toEqual(['text 21']);
      store.close();
      expect(texts()).toEqual([]);
      store.open(ADA);
      expect(pending()).toEqual(['hello']);
      await answerWith(answer, 77);
      expect(ids()).toEqual([1, 2, 3, 77]);
    });

    it('stays when the messages are loaded without it', () => {
      loadsAgain(mine(1), theirs(2), mine(3), theirs(4));
      expect(texts()).toEqual(['text 1', 'text 2', 'text 3', 'text 4', 'hello']);
      expect(pending()).toEqual(['hello']);
    });

    it('is listed once, with the same key, when the messages loaded before the answer have it', async () => {
      const key = keys().at(-1);
      loadsAgain(mine(1), theirs(2), mine(3), mine(77, 'hello'));
      expect(ids()).toEqual([1, 2, 3, 77]);
      expect(keys().at(-1)).toBe(key);
      await answerWith(answer, 77);
      expect(ids()).toEqual([1, 2, 3, 77]);
      expect(keys().at(-1)).toBe(key);
    });

    it('is not mistaken for the same text sent before', async () => {
      await answerWith(answer, 77);
      hold<MessageResponse>(messageApi.saveMessage);
      void store.sendText('hello');
      loadsAgain(mine(1), theirs(2), mine(3), mine(77, 'hello'));
      expect(ids()).toEqual([1, 2, 3, 77, undefined]);
    });

    it('is listed next to the same text sent from another device meanwhile', async () => {
      loadsAgain(mine(1), theirs(2), mine(3), mine(76, 'hello'));
      await answerWith(answer, 77);
      expect(ids()).toEqual([1, 2, 3, 76, 77]);
      expect(new Set(keys()).size).toBe(5);
    });

    it('is listed in the order of the server when a message arrived before its answer', async () => {
      receiveText(78);
      expect(ids()).toEqual([1, 2, 3, 78, undefined]);
      await answerWith(answer, 77);
      expect(ids()).toEqual([1, 2, 3, 77, 78]);
    });

    it('does not replace a newer message in the chat list', async () => {
      receiveText(78);
      await answerWith(answer, 77);
      expect(listed('chat-1')?.lastMessage).toBe('text 78');
    });

    it('is in the chat list once it is sent, also when its chat was left', async () => {
      store.open(ALAN);
      await answerWith(answer, 77);
      expect(listed('chat-1')?.lastMessage).toBe('hello');
    });

    it.each([
      ['while it is being deleted', () => { hold(messageApi.deleteMessage); }],
      ['after it was deleted', () => {}],
    ])('is not listed again by an answer that comes %s', async (_, prepare) => {
      loadsAgain(mine(1), theirs(2), mine(3), mine(77, 'hello'));
      prepare();
      store.deleteMessage(77);
      await answerWith(answer, 77);
      expect(ids()).toEqual([1, 2, 3]);
    });

    it('is not shown as seen, and keeps its key when it was seen before the answer', async () => {
      const key = keys().at(-1);
      receive({ type: 'SEEN', chatId: 'chat-1' });
      expect(store.messages().at(-1)).toMatchObject({ content: 'hello' });
      expect(store.messages().at(-1)?.state).toBeUndefined();
      messageApi.getMessagesByChatId.mockReturnValueOnce(of([mine(77, 'hello', { state: 'SEEN' })]));
      await answerWith(answer, 77);
      expect(store.messages()).toMatchObject([{ id: 77, state: 'SEEN' }]);
      expect(keys()).toEqual([key]);
    });

    it('does not keep an edit of the last sent message out of the chat list', () => {
      store.editMessage(3, 'edited');
      expect(listed('chat-1')?.lastMessage).toBe('edited');
    });

    it('leaves together with those behind it when it cannot be sent', async () => {
      void store.sendText('second');
      expect(pending()).toEqual(['hello', 'second']);
      answer.error(new Error('fail'));
      await vi.advanceTimersByTimeAsync(0);
      expect(ids()).toEqual([1, 2, 3]);
    });
  });

  describe('a text with the same words as an older one, while it is on its way', () => {
    let onServer: MessageResponse[];

    beforeEach(() => {
      onServer = [mine(1), mine(3, 'ok')];
      messageApi.getMessagesByChatId.mockImplementation(({ chatId }) => of(chatId === 'chat-1' ? structuredClone(onServer) : [theirs(21)]));
    });

    const leaveAndReturn = () => {
      store.open(ALAN);
      store.open(ADA);
    };
    const send = (text: string) => {
      const answer = hold<MessageResponse>(messageApi.saveMessage);
      void store.sendText(text);
      return async (id: number) => {
        answer.next({ id });
        await vi.advanceTimersByTimeAsync(0);
      };
    };
    const keys = () => store.messages().map(messageKey);

    it('stays when its chat is left and opened again, also after another load', async () => {
      store.open(ADA);
      const answer = send('ok');
      const key = keys().at(-1);
      leaveAndReturn();
      expect(ids()).toEqual([1, 3, undefined]);
      reconnected.next();
      expect(keys()).toEqual([1, 3, key]);
      await answer(77);
      expect(ids()).toEqual([1, 3, 77]);
      expect(keys()).toEqual([1, 3, key]);
    });

    it('stays when it was sent before the messages were loaded', () => {
      const messages = hold<MessageResponse[]>(messageApi.getMessagesByChatId);
      store.open(ADA);
      send('ok');
      messages.next(onServer);
      expect(ids()).toEqual([1, 3, undefined]);
    });

    it('stays when the older one was sent just before it, and answered while another chat was open', async () => {
      store.open(ADA);
      const answer = send('hi');
      send('hi');
      store.open(ALAN);
      await answer(77);
      onServer.push(mine(77, 'hi'));
      store.open(ADA);
      expect(ids()).toEqual([1, 3, 77, undefined]);
      expect(new Set(keys()).size).toBe(4);
    });

    it('is still found when the server has it', () => {
      store.open(ADA);
      send('ok');
      const key = keys().at(-1);
      onServer.push(mine(77, 'ok'));
      leaveAndReturn();
      expect(ids()).toEqual([1, 3, 77]);
      expect(keys().at(-1)).toBe(key);
    });
  });

  describe('when a message is seen before the answer to sending it', () => {
    const GIF = new File(['GIF89a'], 'photo.gif', { type: 'image/gif' });
    const seen = (chatId = 'chat-1') => receive({ type: 'SEEN', chatId });
    const lastState = () => store.messages().at(-1)?.state;
    /** What the server has from now on. */
    const serverHas = (...messages: MessageResponse[]) =>
      messageApi.getMessagesByChatId.mockImplementation(() => of(structuredClone(messages)));

    beforeEach(() => store.open(ADA));

    it.each([
      ['text', () => { void store.sendText('hello'); }, 'saveMessage'],
      ['image', () => store.sendImage(GIF), 'uploadMessage'],
      ['voice message', () => store.sendVoice(store.openChat()!, new Blob(['audio'])), 'uploadMessage'],
    ] as const)('shows the %s as seen', async (type, send, request) => {
      const answer = hold<MessageResponse>(messageApi[request]);
      send();
      await vi.waitFor(() => expect(messageApi[request]).toHaveBeenCalled());
      seen();
      serverHas(mine(78, 'sent', { state: 'SEEN' }));
      answer.next({ id: 78 });
      await vi.advanceTimersByTimeAsync(0);

      expect(lastState()).toBe('SEEN');
      expect(ids()).toEqual([78]);
      expect(store.localAudioUrl(store.messages()[0])).toBe(type === 'voice message' ? 'blob:1' : null);
    });

    it('leaves it as sent when only an earlier message was seen', async () => {
      const answer = hold<MessageResponse>(messageApi.saveMessage);
      const sent = store.sendText('hello');
      seen();
      serverHas(mine(3, 'text 3', { state: 'SEEN' }), mine(77, 'hello'));
      answer.next({ id: 77 });
      await sent;
      expect(store.messages().map(({ state }) => state)).toEqual(['SEEN', 'SENT']);
    });

    /** Unlike texts, voice messages are not sent one after another. */
    const sendVoice = () => {
      const answer = hold<MessageResponse>(messageApi.uploadMessage);
      store.sendVoice(ADA, new Blob(['audio']));
      return answer;
    };

    it.each(['is answered', 'fails'])('loads the messages once for several, when the last one %s', last => {
      const answers = Array.from({ length: 5 }, sendVoice);
      seen();
      serverHas(...answers.map((_, index) => mine(80 + index, undefined, { state: 'SEEN' })));
      messageApi.getMessagesByChatId.mockClear();
      answers.slice(0, 4).forEach((answer, index) => answer.next({ id: 80 + index }));
      expect(messageApi.getMessagesByChatId).not.toHaveBeenCalled();

      if (last === 'fails') {
        answers[4].error(new Error('fail'));
      } else {
        answers[4].next({ id: 84 });
      }
      expect(messageApi.getMessagesByChatId).toHaveBeenCalledOnce();
      expect(store.messages().every(({ state }) => state === 'SEEN')).toBe(true);
    });

    it('loads the messages once after several texts, also when each of them was seen', async () => {
      const answers = Array.from({ length: 5 }, () => hold<MessageResponse>(messageApi.saveMessage));
      answers.forEach((_, index) => void store.sendText(`text ${80 + index}`));
      serverHas(...answers.map((_, index) => mine(80 + index, undefined, { state: 'SEEN' })));
      messageApi.getMessagesByChatId.mockClear();
      for (const [index, answer] of answers.entries()) {
        expect(messageApi.getMessagesByChatId).not.toHaveBeenCalled();
        seen();
        answer.next({ id: 80 + index });
        await vi.advanceTimersByTimeAsync(0);
      }
      expect(messageApi.getMessagesByChatId).toHaveBeenCalledOnce();
      expect(ids()).toEqual([80, 81, 82, 83, 84]);
      expect(store.messages().every(({ state }) => state === 'SEEN')).toBe(true);
    });

    it('loads nothing when no one saw it, when another chat was seen or when it was seen before sending', async () => {
      seen();
      const answer = hold<MessageResponse>(messageApi.saveMessage);
      const sent = store.sendText('hello');
      seen('chat-2');
      messageApi.getMessagesByChatId.mockClear();
      answer.next({ id: 77 });
      await sent;
      await store.sendText('hello again');
      expect(messageApi.getMessagesByChatId).not.toHaveBeenCalled();
    });

    it('loads nothing when the chat was left, but does when it was left and opened again', () => {
      const [first, second] = [sendVoice(), sendVoice()];
      store.open(ALAN);
      seen();
      messageApi.getMessagesByChatId.mockClear();
      first.next({ id: 77 });
      expect(messageApi.getMessagesByChatId).not.toHaveBeenCalled();

      store.open(ADA);
      serverHas(mine(77, 'one', { state: 'SEEN' }), mine(78, 'two', { state: 'SEEN' }));
      second.next({ id: 78 });
      expect(lastState()).toBe('SEEN');
    });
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
