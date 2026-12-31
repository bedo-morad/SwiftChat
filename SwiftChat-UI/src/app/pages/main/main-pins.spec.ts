import { of, Subject, throwError } from 'rxjs';

import { PinMessageResponse } from '../../services/models/pin-message-response';
import { END, scrollUp } from './layout.testing';
import { closePage, MainPage, openPage, PageOptions, textOf } from './main.testing';
import { ADA, ALAN, mine, theirImage, theirs, theirVoice } from './test-data.testing';

vi.mock('sockjs-client', () => ({ default: vi.fn() }));

describe('Main page: pinned message', () => {
  let page: MainPage;

  async function open(pinnedMessageId: number | null = null, messages: PageOptions['messages'] = undefined): Promise<void> {
    page = await openPage({ chats: [{ ...ADA, pinnedMessageId }, ALAN], messages });
    await page.openChat('Ada Lovelace');
  }

  afterEach(() => closePage(page));

  const banner = () => page.find('.pinned-banner');
  /** The message in the banner, or '' without a banner. */
  const pinned = () => page.text('.pinned-banner .pinned-snippet');
  const pin = (messageId: number, chatId = 'chat-1') =>
    page.receive({ type: 'PIN', chatId, messageId, pinnedMessageId: messageId });

  describe('banner', () => {
    it('shows the pinned message when its chat is opened, and only there', async () => {
      await open(11);
      expect(page.text('.pinned-label')).toBe('PINNED MESSAGE');
      expect(pinned()).toBe('mine');
      expect(banner()!.getAttribute('aria-label')).toBe('Jump to pinned message: mine');

      await page.openChat('Alan Turing');
      expect(banner()).toBeNull();
      await page.openChat('Ada Lovelace');
      expect(pinned()).toBe('mine');
    });

    it('shows the pinned message when its chat is opened from the contact list', async () => {
      await open(11);
      page.chatApi.createChat.mockReturnValue(of({ response: 'chat-1' }));
      const openFromContacts = async () => {
        await page.click('Start a new conversation');
        await page.openChat('Katherine Johnson');
      };
      await openFromContacts();
      expect(pinned()).toBe('mine');

      await page.openChat('Alan Turing');
      await openFromContacts();
      expect(pinned()).toBe('mine');
    });

    it('is missing without a pin, or when the pinned message is not in the conversation', async () => {
      await open();
      expect(banner()).toBeNull();
      await pin(999);
      expect(banner()).toBeNull();
    });

    it('is missing in an empty chat and in a long one without a pin, which both have a message box', async () => {
      await open(null, { 'chat-1': Array.from({ length: 40 }, (_, index) => theirs(100 + index)) });
      expect(page.messages).toHaveLength(40);
      expect(banner()).toBeNull();
      expect(page.messageBox).toBeTruthy();

      await page.openChat('Alan Turing');
      expect(page.messages).toEqual([]);
      expect(banner()).toBeNull();
      expect(page.messageBox).toBeTruthy();
    });

    it('names images and voice messages and shows their icon', async () => {
      await open(21, { 'chat-1': [theirImage(21), theirVoice(22)] });
      expect(pinned()).toBe('Attachment');
      expect(banner()!.querySelector('.fa-image')).not.toBeNull();
      await pin(22);
      expect(pinned()).toBe('Voice message');
      expect(banner()!.querySelector('.fa-microphone')).not.toBeNull();
    });

    it('scrolls to the message and highlights it for a moment', async () => {
      await open(12);
      const highlighted = () => page.message('theirs').querySelector('.pinned-highlight') !== null;
      await page.click(banner()!);

      expect(vi.mocked(HTMLElement.prototype.scrollIntoView).mock.contexts).toEqual([page.message('theirs')]);
      expect(highlighted()).toBe(true);
      await page.settle(1499);
      expect(highlighted()).toBe(true);
      await page.settle(1);
      expect(highlighted()).toBe(false);
    });

    it('highlights for the whole moment after a second jump', async () => {
      await open(12);
      await page.click(banner()!);
      await page.settle(1000);
      await page.click(banner()!);
      await page.settle(1499);
      expect(page.find('.pinned-highlight')).not.toBeNull();
      await page.settle(1);
      expect(page.find('.pinned-highlight')).toBeNull();
    });

    it('stays in view when a new message arrives right after the jump', async () => {
      await open(12);
      const stream = page.get('.message-stream');
      scrollUp(stream);
      const { scrollTop } = stream;
      await page.click(banner()!);
      await page.receiveText('news', 55);
      expect(stream.scrollTop).toBe(scrollTop);
    });

    it('does not stop another chat from opening at its newest message right after a jump', async () => {
      await open(12);
      await page.click(banner()!);
      const stream = page.get('.message-stream');
      scrollUp(stream);
      await page.openChat('Alan Turing');
      expect(stream.scrollTop).toBe(END);
    });
  });

  describe('from the menu', () => {
    it('pins a message and unpins it again', async () => {
      await open();
      await page.choose('Pin', 'mine');
      expect(page.messageApi.pinMessage).toHaveBeenCalledExactlyOnceWith({ messageId: 11 });
      expect(pinned()).toBe('mine');
      expect(page.menuItems).toEqual([]);

      await page.toggleMenu('theirs');
      expect(page.menuItems).toEqual(['Pin']);
      await page.choose('Unpin', 'mine');
      expect(page.messageApi.unpinMessage).toHaveBeenCalledExactlyOnceWith({ messageId: 11 });
      expect(banner()).toBeNull();
    });

    it('pins a received message, still so after opening another chat', async () => {
      await open();
      await page.choose('Pin', 'theirs');
      expect(page.messageApi.pinMessage).toHaveBeenCalledExactlyOnceWith({ messageId: 12 });
      expect(pinned()).toBe('theirs');
      await page.openChat('Alan Turing');
      await page.openChat('Ada Lovelace');
      expect(pinned()).toBe('theirs');
    });

    it('sends one request at a time', async () => {
      await open();
      const answer = new Subject<PinMessageResponse>();
      page.messageApi.pinMessage.mockReturnValueOnce(answer);
      await page.choose('Pin', 'mine');
      await page.choose('Pin', 'theirs');
      expect(page.messageApi.pinMessage).toHaveBeenCalledOnce();
      answer.next({ chatId: 'chat-1', pinnedMessageId: 11 });
      await page.settle();
      expect(pinned()).toBe('mine');
    });

    it('does not show the pin in a chat opened before the answer', async () => {
      await open(null, { 'chat-1': [mine(11, 'mine')], 'chat-2': [theirs(11, 'other')] });
      const answer = new Subject<PinMessageResponse>();
      page.messageApi.pinMessage.mockReturnValueOnce(answer);
      await page.choose('Pin', 'mine');
      await page.openChat('Alan Turing');
      answer.next({ chatId: 'chat-1', pinnedMessageId: 11 });
      await page.settle();
      expect(banner()).toBeNull();
      await page.openChat('Ada Lovelace');
      expect(pinned()).toBe('mine');
    });

    it('says so when it fails, and can be tried again', async () => {
      await open();
      page.messageApi.pinMessage.mockReturnValueOnce(throwError(() => new Error('fail')));
      await page.choose('Pin', 'mine');
      expect(page.toast.error).toHaveBeenLastCalledWith('Could not pin message. Try again.');
      expect(banner()).toBeNull();

      await page.choose('Pin', 'mine');
      page.messageApi.unpinMessage.mockReturnValueOnce(throwError(() => new Error('fail')));
      await page.choose('Unpin', 'mine');
      expect(page.toast.error).toHaveBeenLastCalledWith('Could not unpin message. Try again.');
      expect(pinned()).toBe('mine');
    });
  });

  describe('live', () => {
    it('follows PIN and UNPIN, and the text of an edited message', async () => {
      await open();
      await pin(11);
      expect(pinned()).toBe('mine');
      await page.receive({
        type: 'EDIT', messageType: 'TEXT', chatId: 'chat-1', messageId: 11,
        content: 'mine edited', editedAt: '2026-01-01T12:00:00',
      });
      expect(pinned()).toBe('mine edited');
      await page.receive({ type: 'UNPIN', chatId: 'chat-1', messageId: 12, pinnedMessageId: 11 });
      expect(pinned()).toBe('mine edited');
      await page.receive({ type: 'UNPIN', chatId: 'chat-1', messageId: 11, pinnedMessageId: null });
      expect(banner()).toBeNull();
    });

    it('goes away with a deleted message', async () => {
      await open(12);
      await page.receive({ type: 'DELETED', chatId: 'chat-1', messageId: 12 });
      expect(banner()).toBeNull();
    });

    it('is there when a chat pinned from elsewhere is opened', async () => {
      await open(null, { 'chat-2': [theirs(31, 'from Alan')] });
      await pin(31, 'chat-2');
      expect(banner()).toBeNull();
      await page.openChat('Alan Turing');
      expect(pinned()).toBe('from Alan');
    });
  });

  it('goes away with a message deleted here, and comes back when that fails', async () => {
    await open(11);
    const answer = new Subject<void>();
    page.messageApi.deleteMessage.mockReturnValueOnce(answer);
    await page.deleteMessage('mine');
    expect(banner()).toBeNull();
    answer.error({ status: 500 });
    await page.settle();
    expect(pinned()).toBe('mine');
    await page.toggleMenu('mine');
    expect(textOf(page.get('.pin-item'))).toBe('Unpin');
  });
});
