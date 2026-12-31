import { of, Subject } from 'rxjs';

import { END, scrollUp } from './layout.testing';
import { closePage, MainPage, openPage } from './main.testing';
import { ADA, ALAN } from './test-data.testing';

vi.mock('sockjs-client', () => ({ default: vi.fn() }));

describe('Main page: live events', () => {
  let page: MainPage;

  beforeEach(async () => page = await openPage());

  afterEach(() => closePage(page));

  const EDIT_OF_THEIRS = {
    type: 'EDIT', messageType: 'TEXT', chatId: 'chat-1', messageId: 12,
    content: 'edited elsewhere', editedAt: '2026-01-01T12:00:00',
  } as const;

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
      scrollUp(stream);
      await page.receiveText('news', 55);
      expect(stream.scrollTop).toBe(END);
    });

    it('does not move someone who is reading old messages when messages are seen or edited', async () => {
      const stream = page.get('.message-stream');
      scrollUp(stream);
      const { scrollTop } = stream;
      await page.receive({ type: 'SEEN', chatId: 'chat-1' });
      expect(stream.scrollTop).toBe(scrollTop);
      await page.receive(EDIT_OF_THEIRS);
      expect(stream.scrollTop).toBe(scrollTop);
    });

    describe('tells the server that a new message was seen', () => {
      beforeEach(() => page.messageApi.setMessagesToSeen.mockClear());

      it('at once, without a click', async () => {
        await page.receiveText('news', 55);
        expect(page.seenRequests).toEqual(['chat-1']);
        await page.click(page.messageBox);
        expect(page.seenRequests).toEqual(['chat-1']);
      });

      it('only when the user is back in a hidden tab, once for all messages', async () => {
        await page.showTab(false);
        await page.receiveText('news', 55);
        await page.receiveText('more', 56);
        expect(page.seenRequests).toEqual([]);
        await page.showTab(true);
        expect(page.seenRequests).toEqual(['chat-1']);
      });

      it('but nothing when the user comes back and nothing new arrived in that chat', async () => {
        await page.showTab(false);
        await page.receive({ type: 'SEEN', chatId: 'chat-1' });
        await page.receiveText('other', 57, 'chat-2');
        await page.showTab(true);
        expect(page.seenRequests).toEqual([]);
        expect(page.unread('Alan Turing')).toBe('2');
      });
    });

    describe('shows with check marks', () => {
      const mark = (message: string) =>
        page.message(message).querySelector('.message-meta [aria-label]:not(button)')?.getAttribute('aria-label');

      it('that the other person has seen the messages', async () => {
        expect(mark('mine')).toBe('Sent');
        await page.receive({ type: 'SEEN', chatId: 'chat-2' });
        expect(mark('mine')).toBe('Sent');
        await page.receive({ type: 'SEEN', chatId: 'chat-1' });
        expect(mark('mine')).toBe('Seen');
      });

      it('that the user has seen the messages of the other person', async () => {
        expect(mark('theirs')).toBe('Seen');
        await page.showTab(false);
        await page.receiveText('news', 55);
        expect(mark('news')).toBe('Sent');
        await page.showTab(true);
        expect(mark('news')).toBe('Seen');
        expect(mark('mine')).toBe('Sent');
      });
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

    it('does not move someone who is reading old messages when a message is deleted', async () => {
      const stream = page.get('.message-stream');
      scrollUp(stream);
      const { scrollTop } = stream;
      await page.receive({ type: 'DELETED', chatId: 'chat-1', messageId: 12 });
      expect(page.messages).toEqual(['mine']);
      expect(stream.scrollTop).toBe(scrollTop);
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

    it('leaves the open menu and the draft alone when another message is deleted or edited', async () => {
      await page.toggleMenu('mine');
      await page.receive(EDIT_OF_THEIRS);
      expect(page.menuItems).toEqual(['Edit', 'Pin', 'Delete']);
      await page.receiveText('news', 55);
      await page.receive({ type: 'DELETED', chatId: 'chat-1', messageId: 55 });
      expect(page.menuItems).toEqual(['Edit', 'Pin', 'Delete']);

      await page.toggleMenu('mine');
      await page.choose('Edit', 'mine');
      await page.type('draft', page.editor);
      await page.receive({ ...EDIT_OF_THEIRS, content: 'edited again' });
      expect(page.messages).toEqual(['[editor]', 'edited again']);
      await page.receive({ type: 'DELETED', chatId: 'chat-1', messageId: 12 });
      expect(page.messages).toEqual(['[editor]']);
      expect(page.editor.value).toBe('draft');
    });

    it('keeps the focus on a message when the one above it is deleted', async () => {
      const menuButton = () => page.message('theirs').querySelector<HTMLElement>('[aria-label="Message actions"]')!;
      menuButton().focus();
      await page.receive({ type: 'DELETED', chatId: 'chat-1', messageId: 11 });
      expect(document.activeElement).toBe(menuButton());
    });

    it('updates an edited message, and the echo of an own edit changes nothing', async () => {
      for (let times = 0; times < 2; times++) {
        await page.receive(EDIT_OF_THEIRS);
        expect(page.messages).toEqual(['mine', 'edited elsewhere']);
        expect(page.message(12).textContent).toContain('edited ·');
        expect(page.preview('Ada Lovelace')).toBe('edited elsewhere');
      }
    });

    it('keeps the time of the last message in the chat list when it is edited', async () => {
      await page.receive(EDIT_OF_THEIRS);
      expect(page.preview('Ada Lovelace')).toBe('edited elsewhere');
      expect(page.listTime('Ada Lovelace')).toBe('10:00');
    });

    it('keeps the editor and its draft when messages are seen, pinned or received', async () => {
      await page.choose('Edit', 'mine');
      await page.type('draft', page.editor);
      for (const event of [
        { type: 'SEEN', chatId: 'chat-1' },
        { type: 'PIN', chatId: 'chat-1', messageId: 11, pinnedMessageId: 11 },
        { type: 'MESSAGE', messageType: 'TEXT', chatId: 'chat-1', messageId: 55, content: 'news' },
      ] as const) {
        await page.receive(event);
        expect(page.messages[0]).toBe('[editor]');
        expect(page.editor.value).toBe('draft');
      }
      await page.click('Save');
      expect(page.messages).toEqual(['draft', 'theirs', 'news']);
    });

    it('does not scroll an open editor out of view, and follows new messages again once it is closed', async () => {
      const stream = page.get('.message-stream');
      await page.choose('Edit', 'mine');
      scrollUp(stream);
      const { scrollTop } = stream;
      await page.receiveText('news', 55);
      expect(stream.scrollTop).toBe(scrollTop);

      await page.click('Cancel');
      expect(stream.scrollTop).toBe(scrollTop);
      await page.receiveText('more', 56);
      expect(stream.scrollTop).toBe(END);
    });

    it('scrolls to a text that the user sends while the editor is open, and keeps the draft', async () => {
      await page.choose('Edit', 'mine');
      await page.type('draft', page.editor);
      const stream = page.get('.message-stream');
      scrollUp(stream);
      await page.send('on my way');
      expect(stream.scrollTop).toBe(END);
      expect(page.editor.value).toBe('draft');
    });

    it('leaves an open editor in view when a message arrives while a text of the user is being sent', async () => {
      page.messageApi.saveMessage.mockReturnValueOnce(new Subject());
      await page.choose('Edit', 'mine');
      await page.send('on my way');
      const stream = page.get('.message-stream');
      scrollUp(stream);
      const { scrollTop } = stream;
      await page.receiveText('news', 55);
      expect(page.messages).toEqual(['[editor]', 'theirs', 'news', 'on my way']);
      expect(stream.scrollTop).toBe(scrollTop);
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

    it('adds a chat when the first message from someone new is a voice message', async () => {
      await page.receive({
        type: 'AUDIO', messageType: 'AUDIO', chatId: 'chat-3', messageId: 55,
        senderId: 'katherine', chatName: 'Katherine Johnson',
      });
      expect(page.chatNames).toEqual(['Katherine Johnson', 'Ada Lovelace', 'Alan Turing']);
      expect(page.preview('Katherine Johnson')).toBe('Voice message');
      expect(page.unread('Katherine Johnson')).toBe('1');
    });

    it('adds a chat when the first message from someone new is an image', async () => {
      await page.receive({
        type: 'IMAGE', messageType: 'IMAGE', chatId: 'chat-3', messageId: 55, media: btoa('GIF89a'),
        senderId: 'katherine', chatName: 'Katherine Johnson',
      });
      expect(page.chatNames).toEqual(['Katherine Johnson', 'Ada Lovelace', 'Alan Turing']);
      expect(page.preview('Katherine Johnson')).toBe('Attachment');
      expect(page.unread('Katherine Johnson')).toBe('1');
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

    it.each([
      ['an image', { type: 'IMAGE', messageType: 'IMAGE', media: btoa('GIF89a') }],
      ['a voice message', { type: 'AUDIO', messageType: 'AUDIO' }],
    ] as const)('ends when %s arrives', async (_, event) => {
      await page.openChat('Ada Lovelace');
      await typing('chat-1');
      await page.receive({ ...event, chatId: 'chat-1', messageId: 55 });
      expect(bubble()).toBeNull();
    });

    it('lasts 3 seconds again when it starts anew after a message', async () => {
      await page.openChat('Ada Lovelace');
      await typing('chat-1');
      await page.settle(1000);
      await page.receiveText('first part', 55);
      await page.settle(1000);
      await typing('chat-1');
      await page.settle(2999);
      expect(bubble()).not.toBeNull();
      await page.settle(1);
      expect(bubble()).toBeNull();
    });
  });
});
