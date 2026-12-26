import { of } from 'rxjs';

import { closePage, MainPage, openPage } from './main.testing';
import { ADA, ALAN } from './test-data.testing';

vi.mock('sockjs-client', () => ({ default: vi.fn() }));

describe('Main page: live events', () => {
  let page: MainPage;

  beforeEach(async () => page = await openPage());

  afterEach(() => closePage(page));

  describe('in the open chat', () => {
    beforeEach(() => page.openChat('Ada Lovelace'));

    it('adds a message at the end and updates the chat list without an unread badge', async () => {
      await page.receiveText('news', 55);

      expect(page.messages).toEqual(['mine', 'theirs', 'news']);
      expect(page.message('news').classList).not.toContain('self-message');
      expect(page.preview('Ada Lovelace')).toBe('news');
      expect(page.listTime('Ada Lovelace')).toBe('12:00');
      expect(page.unread('Ada Lovelace')).toBe('');
    });

    it('lists a message once when it is announced twice', async () => {
      await page.receiveText('news', 55);
      await page.receiveText('news', 55);
      expect(page.messages).toEqual(['mine', 'theirs', 'news']);
    });

    it('adds images and voice messages', async () => {
      await page.receive({ type: 'IMAGE', messageType: 'IMAGE', chatId: 'chat-1', messageId: 55, media: btoa('GIF89a') });
      expect(page.preview('Ada Lovelace')).toBe('Attachment');
      expect(page.message(55).querySelector('img')!.src).toBe(`data:image/gif;base64,${btoa('GIF89a')}`);

      await page.receive({ type: 'AUDIO', messageType: 'AUDIO', chatId: 'chat-1', messageId: 56 });
      expect(page.preview('Ada Lovelace')).toBe('Voice message');
      expect(page.messages).toEqual(['mine', 'theirs', '[image]', '[voice]']);
    });

    it('scrolls to a new message', async () => {
      const stream = page.get('.message-stream');
      Object.defineProperty(stream, 'scrollHeight', { get: () => 9999 });
      stream.scrollTop = 0;
      await page.receiveText('news', 55);
      expect(stream.scrollTop).toBe(9999);
    });

    it('has told the server that a new message was seen once the message box is clicked', async () => {
      const before = page.seenRequests.length;
      await page.receiveText('news', 55);
      await page.click(page.messageBox);
      expect(page.seenRequests.slice(before)).toContain('chat-1');
    });

    it('shows that the other person has seen the messages', async () => {
      const mark = () => page.message('mine').querySelector('.message-meta [aria-label]:not(button)')?.getAttribute('aria-label');
      expect(mark()).toBe('Sent');
      await page.receive({ type: 'SEEN', chatId: 'chat-2' });
      expect(mark()).toBe('Sent');
      await page.receive({ type: 'SEEN', chatId: 'chat-1' });
      expect(mark()).toBe('Seen');
    });

    it('removes a deleted message and does not reload the list for one it does not show', async () => {
      const reloads = page.chatApi.getChatsByRecipientId.mock;
      await page.receiveText('news', 55);
      await page.receive({ type: 'DELETED', chatId: 'chat-1', messageId: 11 });
      expect(page.messages).toEqual(['theirs', 'news']);
      expect(reloads.calls).toHaveLength(2);

      await page.receive({ type: 'DELETED', chatId: 'chat-1', messageId: 11 });
      expect(page.messages).toEqual(['theirs', 'news']);
      expect(reloads.calls).toHaveLength(2);
    });

    it('closes the menu, the editor and the delete question of a deleted message', async () => {
      await page.toggleMenu('mine');
      await page.receive({ type: 'DELETED', chatId: 'chat-1', messageId: 11 });
      expect(page.menuItems).toEqual([]);

      await page.reload();
      page.sockets.at(-1)!.accept();
      await page.openChat('Ada Lovelace');
      await page.choose('Edit', 'mine');
      await page.receive({ type: 'DELETED', chatId: 'chat-1', messageId: 11 });
      expect(page.messages).toEqual(['theirs']);

      await page.reload();
      page.sockets.at(-1)!.accept();
      await page.openChat('Ada Lovelace');
      await page.choose('Delete', 'mine');
      await page.receive({ type: 'DELETED', chatId: 'chat-1', messageId: 12 });
      expect(page.find('.delete-modal')).not.toBeNull();
      await page.receive({ type: 'DELETED', chatId: 'chat-1', messageId: 11 });
      expect(page.find('.delete-modal')).toBeNull();
    });

    it('updates an edited message, and the echo of an own edit changes nothing', async () => {
      const edit = {
        type: 'EDIT', messageType: 'TEXT', chatId: 'chat-1', messageId: 12,
        content: 'edited elsewhere', editedAt: '2026-01-01T12:00:00',
      } as const;
      for (let times = 0; times < 2; times++) {
        await page.receive(edit);
        expect(page.messages).toEqual(['mine', 'edited elsewhere']);
        expect(page.message(12).textContent).toContain('edited ·');
        expect(page.preview('Ada Lovelace')).toBe('edited elsewhere');
      }
    });

    it('closes the editor when the message is edited elsewhere', async () => {
      await page.choose('Edit', 'mine');
      await page.receive({
        type: 'EDIT', messageType: 'TEXT', chatId: 'chat-1', messageId: 11, content: 'changed', editedAt: '2026-01-01T12:00:00',
      });
      expect(page.messages).toEqual(['changed', 'theirs']);
      expect(page.preview('Ada Lovelace')).toBe('Hello');
    });
  });

  describe('in other chats', () => {
    it('counts new messages and shows the last one', async () => {
      await page.openChat('Ada Lovelace');
      await page.receiveText('one', 55, 'chat-2');
      await page.receive({ type: 'IMAGE', messageType: 'IMAGE', chatId: 'chat-2', messageId: 56, media: 'x' });

      expect(page.messages).toEqual(['mine', 'theirs']);
      expect(page.unread('Alan Turing')).toBe('3');
      expect(page.preview('Alan Turing')).toBe('Attachment');
      expect(page.listTime('Alan Turing')).toBe('12:00');
      expect(page.preview('Ada Lovelace')).toBe('Hello');
    });

    it('puts a chat with someone new at the top', async () => {
      await page.receive({
        type: 'MESSAGE', messageType: 'TEXT', chatId: 'chat-3', messageId: 55, content: 'Hi there',
        senderId: 'katherine', chatName: 'Katherine Johnson',
      });
      expect(page.chatNames).toEqual(['Katherine Johnson', 'Ada Lovelace', 'Alan Turing']);
      expect(page.preview('Katherine Johnson')).toBe('Hi there');
      expect(page.unread('Katherine Johnson')).toBe('1');

      await page.openChat('Katherine Johnson');
      await page.send('Hello');
      expect(page.messageApi.saveMessage.mock.lastCall![0].body)
        .toMatchObject({ chatId: 'chat-3', senderId: 'me', recipientId: 'katherine' });
    });

    it.each([
      ['EDIT', { type: 'EDIT', messageType: 'TEXT', content: 'changed', editedAt: '2026-01-01T12:00:00' }],
      ['DELETED', { type: 'DELETED' }],
    ] as const)('reloads the list on %s without adding a chat or an unread message', async (_, event) => {
      page.chatApi.getChatsByRecipientId.mockClear();
      await page.receive({ ...event, chatId: 'chat-unknown', messageId: 99 });
      expect(page.chatApi.getChatsByRecipientId).toHaveBeenCalledOnce();
      expect(page.chatNames).toEqual(['Ada Lovelace', 'Alan Turing']);
      expect(page.unread('Ada Lovelace')).toBe('2');
    });

    it('takes the preview from the reloaded list', async () => {
      page.chatApi.getChatsByRecipientId.mockReturnValue(of([ADA, { ...ALAN, lastMessage: 'the one before' }]));
      await page.receive({ type: 'DELETED', chatId: 'chat-2', messageId: 99 });
      expect(page.preview('Alan Turing')).toBe('the one before');
    });
  });

  describe('typing', () => {
    const typing = (chatId: string) => page.receive({ type: 'TYPING', chatId });
    const bubble = () => page.find('[aria-label="Typing"]');

    it('shows in the list and in the open chat, and ends 3 seconds after the last signal', async () => {
      await page.openChat('Ada Lovelace');
      await typing('chat-1');
      expect(page.preview('Ada Lovelace')).toBe('typing…');
      expect(page.preview('Alan Turing')).toBe('Hi');
      expect(bubble()).not.toBeNull();

      await page.settle(2000);
      await typing('chat-1');
      await page.settle(2999);
      expect(bubble()).not.toBeNull();
      await page.settle(1);
      expect(bubble()).toBeNull();
      expect(page.preview('Ada Lovelace')).toBe('Hello');
    });

    it('ends when the message arrives, only in that chat', async () => {
      await page.openChat('Ada Lovelace');
      await typing('chat-1');
      await typing('chat-2');
      expect(page.preview('Alan Turing')).toBe('typing…');
      await page.receiveText('done', 55);
      expect(bubble()).toBeNull();
      expect(page.preview('Ada Lovelace')).toBe('done');
      expect(page.preview('Alan Turing')).toBe('typing…');
    });
  });
});
