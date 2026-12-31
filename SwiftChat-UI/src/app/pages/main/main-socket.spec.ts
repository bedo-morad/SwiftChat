import { of, Subject, throwError } from 'rxjs';

import { ChatResponse } from '../../services/models/chat-response';
import { MessageResponse } from '../../services/models/message-response';
import { closePage, MainPage, openPage } from './main.testing';
import { ADA, ALAN, mine, theirs } from './test-data.testing';

vi.mock('sockjs-client', () => ({ default: vi.fn() }));

describe('Main page: live connection', () => {
  let page: MainPage;

  const open = async (...messages: MessageResponse[]) => {
    page = await openPage({ messages: { 'chat-1': messages }, connected: false });
  };

  afterEach(() => closePage(page));

  it('reconnects with a fresh token and reloads what it missed', async () => {
    await open();
    page.sockets[0].accept();
    expect(page.sockets[0].sent[0]).toContain('Authorization:Bearer token-1');
    expect(page.sockets[0].sent[1]).toContain('destination:/user/me/chat');
    expect(page.chatApi.getChatsByRecipientId).toHaveBeenCalledTimes(1);

    page.keycloak.getValidToken.mockResolvedValue('token-2');
    await page.reconnect();
    expect(page.sockets).toHaveLength(2);
    expect(page.sockets[1].sent[0]).toContain('Authorization:Bearer token-2');
    expect(page.chatApi.getChatsByRecipientId).toHaveBeenCalledTimes(2);
    expect(page.messageApi.getMessagesByChatId).not.toHaveBeenCalled();
  });

  it('does not reconnect after the page is closed', async () => {
    await open();
    page.sockets[0].accept();
    page.close();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(page.sockets).toHaveLength(1);
  });

  it('writes neither the token nor messages to the console', async () => {
    const log = vi.spyOn(console, 'log');
    await open();
    page.sockets[0].accept();
    await page.receiveText('secret', 55);
    expect(page.preview('Ada Lovelace')).toBe('secret');
    expect(log).not.toHaveBeenCalled();
  });

  describe('typing signals', () => {
    beforeEach(async () => {
      await open();
      await page.openChat('Ada Lovelace');
    });

    it('are sent at most every 2 seconds', async () => {
      page.sockets[0].accept();
      await page.type('a');
      await page.settle(1999);
      await page.type('ab');
      expect(page.typingSignals).toEqual(['chat-1']);
      await page.settle(1);
      await page.type('abc');
      expect(page.typingSignals).toEqual(['chat-1', 'chat-1']);
    });

    it('are sent at once after switching chats', async () => {
      page.sockets[0].accept();
      await page.type('a');
      await page.openChat('Alan Turing');
      await page.type('b');
      await page.openChat('Ada Lovelace');
      await page.type('c');
      expect(page.typingSignals).toEqual(['chat-1', 'chat-2', 'chat-1']);
    });

    it('do not count towards the limit when they could not be sent', async () => {
      await page.type('a');
      page.sockets[0].accept();
      await page.type('ab');
      expect(page.typingSignals).toEqual(['chat-1']);
    });

    it('are not sent for blank text', async () => {
      page.sockets[0].accept();
      await page.type('  ');
      expect(page.typingSignals).toEqual([]);
    });
  });

  describe('after a dropped connection', () => {
    /** Reconnects and leaves the request for the messages of the open chat running. */
    async function reconnect(): Promise<(...messages: MessageResponse[]) => Promise<void>> {
      const answer = new Subject<MessageResponse[]>();
      page.messageApi.getMessagesByChatId.mockReturnValueOnce(answer);
      await page.reconnect();
      return sender(answer);
    }

    const sender = (answer: Subject<MessageResponse[]>) => (...loaded: MessageResponse[]) => {
      answer.next(loaded);
      return page.settle();
    };
    const edit = (messageId: number, content: string) => page.receive({
      type: 'EDIT', messageType: 'TEXT', chatId: 'chat-1', messageId, content, editedAt: '2026-01-01T10:00:00',
    });
    const pinned = () => page.text('.pinned-snippet');

    async function openAda(...shown: MessageResponse[]): Promise<void> {
      await open(...shown);
      page.sockets[0].accept();
      await page.openChat('Ada Lovelace');
    }

    it('keeps a message received while the reload runs, and lists it once', async () => {
      await openAda(theirs(1));
      const answer = await reconnect();
      await page.receiveText('text 3', 3);
      await answer(theirs(1), theirs(2));
      expect(page.messages).toEqual(['text 1', 'text 2', 'text 3']);
      await page.receiveText('text 2', 2);
      expect(page.messages).toEqual(['text 1', 'text 2', 'text 3']);
    });

    it('does not bring back a deleted message, even one it had not loaded yet', async () => {
      await openAda(theirs(1), theirs(2));
      const answer = await reconnect();
      await page.receive({ type: 'DELETED', chatId: 'chat-1', messageId: 1 });
      await page.receive({ type: 'DELETED', chatId: 'chat-1', messageId: 3 });
      await answer(theirs(1), theirs(2), theirs(3));
      expect(page.messages).toEqual(['text 2']);
    });

    it('does not bring back a message deleted here', async () => {
      await openAda(theirs(1, 'mine', { senderId: 'me' }), theirs(2));
      const answer = await reconnect();
      await page.deleteMessage('mine');
      await answer(theirs(1), theirs(2));
      expect(page.messages).toEqual(['text 2']);
    });

    it.each([
      ['before', true],
      ['after', false],
    ])('reloads again when a message it had not loaded yet is edited, with that answer %s the first', async (_, editedFirst) => {
      await openAda();
      const answer = await reconnect();
      const second = new Subject<MessageResponse[]>();
      page.messageApi.getMessagesByChatId.mockReturnValueOnce(second);
      await edit(1, 'new');
      const answers = [
        () => sender(second)(theirs(1, 'new', { editedAt: '2026-01-01T10:00:00' })),
        () => answer(theirs(1, 'old')),
      ];
      for (const send of editedFirst ? answers : answers.reverse()) {
        await send();
      }
      expect(page.messages).toEqual(['new']);
    });

    it('ignores the answer when another chat is open by then', async () => {
      await openAda(theirs(1));
      const answer = await reconnect();
      await page.openChat('Alan Turing');
      await answer(theirs(1), theirs(2));
      expect(page.messages).toEqual([]);
    });

    it('stays on the list when the answer arrives after going back on phones', async () => {
      await openAda(theirs(1));
      await page.resize(true);
      const answer = await reconnect();
      await page.browserBack();
      await answer(theirs(1), theirs(2));
      expect(page.find('.chat-panel')).toBeNull();
    });

    it('marks messages that arrived meanwhile as seen, but only if there are any', async () => {
      await openAda(theirs(1, 'old', { state: 'SEEN' }));
      page.messageApi.setMessagesToSeen.mockClear();
      let answer = await reconnect();
      await answer(theirs(1, 'old', { state: 'SEEN' }), mine(2));
      expect(page.seenRequests).toEqual([]);

      answer = await reconnect();
      await answer(theirs(1, 'old', { state: 'SEEN' }), mine(2), theirs(3));
      expect(page.seenRequests).toEqual(['chat-1']);
    });

    it('says once that reloading failed, and keeps what is on screen', async () => {
      await openAda(theirs(1));
      page.chatApi.getChatsByRecipientId.mockReturnValueOnce(throwError(() => ({ status: 500 })));
      page.messageApi.getMessagesByChatId.mockReturnValueOnce(throwError(() => ({ status: 500 })));
      await page.reconnect();
      expect(page.toast.error).toHaveBeenCalledExactlyOnceWith('Could not load new messages. Try again.');
      expect(page.messages).toEqual(['text 1']);
      expect(page.chatNames).toEqual(['Ada Lovelace', 'Alan Turing']);
    });

    it('applies a pin changed while offline and shows no unread badge for the open chat', async () => {
      await openAda(theirs(1));
      page.chatApi.getChatsByRecipientId.mockReturnValueOnce(of([{ ...ADA, pinnedMessageId: 1, unreadCount: 2 }]));
      await page.reconnect();
      expect(pinned()).toBe('text 1');
      expect(page.unread('Ada Lovelace')).toBe('');
    });

    it('keeps the unread badge of a chat that is not open, and its pin out of the open one', async () => {
      await openAda(theirs(1));
      await page.openChat('Alan Turing');
      page.chatApi.getChatsByRecipientId.mockReturnValueOnce(of([{ ...ADA, pinnedMessageId: 1, unreadCount: 3 }, ALAN]));
      await page.reconnect();
      expect(page.unread('Ada Lovelace')).toBe('3');
      expect(page.find('.pinned-banner')).toBeNull();
      expect(page.openChatName).toBe('Alan Turing');
    });

    describe('while the chat list is still reloading', () => {
      let chats: Subject<ChatResponse[]>;

      beforeEach(async () => {
        await open(theirs(1), theirs(2));
        page.sockets[0].accept();
        chats = new Subject();
        page.chatApi.getChatsByRecipientId.mockReturnValueOnce(chats);
        await page.reconnect();
        await page.openChat('Ada Lovelace');
      });

      it('shows a pin missed while offline in a chat opened meanwhile', async () => {
        chats.next([{ ...ADA, pinnedMessageId: 1 }]);
        await page.settle();
        expect(pinned()).toBe('text 1');
      });

      it('keeps a pin that changed meanwhile, also when the chat is opened again', async () => {
        await page.receive({ type: 'PIN', chatId: 'chat-1', messageId: 2, pinnedMessageId: 2 });
        chats.next([{ ...ADA, pinnedMessageId: 1 }, ALAN]);
        await page.settle();
        expect(pinned()).toBe('text 2');
        await page.openChat('Alan Turing');
        await page.openChat('Ada Lovelace');
        expect(pinned()).toBe('text 2');
      });
    });
  });
});
