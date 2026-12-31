import { of, Subject, throwError } from 'rxjs';

import { ChatFavoriteResponse } from '../../services/models/chat-favorite-response';
import { END, scrollUp } from './layout.testing';
import { closePage, MainPage, openPage, PageOptions } from './main.testing';
import { ADA, ALAN, theirs } from './test-data.testing';

vi.mock('sockjs-client', () => ({ default: vi.fn() }));

describe('Main page: chats', () => {
  let page: MainPage;
  const open = async (options?: PageOptions) => page = await openPage(options);

  afterEach(() => closePage(page));

  const isPressed = (button: HTMLElement) => button.getAttribute('aria-pressed') === 'true';
  const isFavorite = () => isPressed(page.get('.chat-header .favorite-button'));

  describe('at the start', () => {
    it('lists the chats with their last message, time and unread badge, and opens none', async () => {
      await open({ chats: [ADA, { ...ALAN, unreadCount: 0 }] });

      expect(page.chatNames).toEqual(['Ada Lovelace', 'Alan Turing']);
      expect(page.preview('Ada Lovelace')).toBe('Hello');
      expect(page.listTime('Ada Lovelace')).toBe('10:00');
      expect(page.unread('Ada Lovelace')).toBe('2');
      expect(page.unread('Alan Turing')).toBe('');
      expect(page.find('[aria-label="No conversation selected"]')).not.toBeNull();
      expect(page.find('.chat-panel')).toBeNull();
      expect(page.seenRequests).toEqual([]);
    });

    it('shows the chats once a slow answer arrives', async () => {
      await open({ chats: [] });
      expect(page.text('.list-empty')).toContain('No conversations yet');

      const answer = new Subject<typeof ADA[]>();
      page.chatApi.getChatsByRecipientId.mockReturnValueOnce(answer);
      await page.reload();
      expect(page.chatNames).toEqual([]);
      answer.next([ADA]);
      await page.settle();
      expect(page.chatNames).toEqual(['Ada Lovelace']);
    });

    it('says so when the chats cannot be loaded', async () => {
      await open();
      page.chatApi.getChatsByRecipientId.mockReturnValueOnce(throwError(() => ({ status: 500 })));
      await page.reload();
      expect(page.toast.error).toHaveBeenCalledExactlyOnceWith('Could not load conversations. Try again.');
      expect(page.chatNames).toEqual([]);
    });

    it('offers account settings and logging out', async () => {
      await open();
      await page.click('Open account settings');
      expect(page.keycloak.accountManagement).toHaveBeenCalledOnce();
      await page.click('Log out');
      expect(page.keycloak.logout).toHaveBeenCalledOnce();
    });
  });

  describe('opening a chat', () => {
    it('shows its name, messages and presence, and marks it as seen', async () => {
      await open({ chats: [{ ...ADA, recipientOnline: true }, ALAN] });
      await page.openChat('Ada Lovelace');

      expect(page.openChatName).toBe('Ada Lovelace');
      expect(page.text('.participant-status')).toBe('Online');
      expect(page.messages).toEqual(['mine', 'theirs']);
      expect(page.messageApi.getMessagesByChatId).toHaveBeenCalledExactlyOnceWith({ chatId: 'chat-1' });
      expect(page.seenRequests).toEqual(['chat-1']);
      expect(page.unread('Ada Lovelace')).toBe('');
      expect(page.unread('Alan Turing')).toBe('1');
      expect(page.chatRow('Ada Lovelace').getAttribute('aria-current')).toBe('true');

      await page.openChat('Alan Turing');
      expect(page.text('.participant-status')).toBe('Offline');
      expect(page.seenRequests).toEqual(['chat-1', 'chat-2']);
      expect(page.chatRow('Ada Lovelace').getAttribute('aria-current')).toBeNull();
    });

    it('leaves the focus in the list in wide windows', async () => {
      await open();
      page.chatRow('Ada Lovelace').focus();
      await page.openChat('Ada Lovelace');
      expect(document.activeElement).toBe(page.chatRow('Ada Lovelace'));
    });

    it('drops the old messages at once and shows the new ones when they arrive', async () => {
      await open();
      await page.openChat('Ada Lovelace');
      const answer = new Subject<ReturnType<typeof theirs>[]>();
      page.messageApi.getMessagesByChatId.mockReturnValueOnce(answer);

      await page.openChat('Alan Turing');
      expect(page.messages).toEqual([]);
      answer.next([theirs(51, 'from Alan')]);
      await page.settle();
      expect(page.messages).toEqual(['from Alan']);
    });

    it('says so when the messages cannot be loaded, and loads them when the chat is selected again', async () => {
      await open();
      page.messageApi.getMessagesByChatId.mockReturnValueOnce(throwError(() => ({ status: 500 })));
      await page.openChat('Ada Lovelace');
      expect(page.toast.error).toHaveBeenCalledExactlyOnceWith('Could not load messages. Try again.');
      expect(page.openChatName).toBe('Ada Lovelace');
      expect(page.messages).toEqual([]);

      await page.openChat('Ada Lovelace');
      expect(page.messages).toEqual(['mine', 'theirs']);
      expect(page.toast.error).toHaveBeenCalledOnce();
    });

    it('keeps the messages on screen when the same chat is selected again', async () => {
      await open();
      await page.openChat('Ada Lovelace');
      page.messageApi.getMessagesByChatId.mockReturnValueOnce(new Subject());
      await page.openChat('Ada Lovelace');
      expect(page.messages).toEqual(['mine', 'theirs']);
    });

    it('ignores a slow answer for a chat that is no longer open', async () => {
      await open();
      const slow = new Subject<ReturnType<typeof theirs>[]>();
      page.messageApi.getMessagesByChatId.mockReturnValueOnce(slow);
      await page.openChat('Alan Turing');
      await page.openChat('Ada Lovelace');
      slow.next([theirs(51, 'from Alan')]);
      await page.settle();
      expect(page.messages).toEqual(['mine', 'theirs']);
    });

    it('shows whether someone is online as the contact list knows it', async () => {
      await open();
      await page.openChat('Ada Lovelace');
      expect(page.text('.participant-status')).toBe('Offline');
      page.chatApi.createChat.mockReturnValueOnce(of({ response: 'chat-1' }));
      await page.click('Start a new conversation');
      await page.openChat('Katherine Johnson');
      expect(page.text('.participant-status')).toBe('Online');
    });

    it('starts at the newest message', async () => {
      await open();
      await page.openChat('Ada Lovelace');
      const stream = page.get('.message-stream');
      scrollUp(stream);
      await page.openChat('Alan Turing');
      expect(stream.scrollTop).toBe(END);
    });
  });

  describe('filters', () => {
    it('removes an opened chat from Unread while keeping it open', async () => {
      await open();
      await page.click(page.filter('Unread'));
      expect(page.chatNames).toEqual(['Ada Lovelace', 'Alan Turing']);
      expect(page.filter('Unread').textContent).toContain('2');

      await page.openChat('Ada Lovelace');
      expect(page.chatNames).toEqual(['Alan Turing']);
      expect(page.filter('Unread').textContent).toContain('1');
      expect(page.openChatName).toBe('Ada Lovelace');
    });

    it('shows a chat created from the contact list under All after starting on Unread', async () => {
      await open();
      await page.click(page.filter('Unread'));
      await page.click('Start a new conversation');
      await page.openChat('Katherine Johnson');

      expect(isPressed(page.filter('All'))).toBe(true);
      expect(isPressed(page.filter('Unread'))).toBe(false);
      expect(page.chatNames).toEqual(['Katherine Johnson', 'Ada Lovelace', 'Alan Turing']);
      expect(page.openChatName).toBe('Katherine Johnson');
      expect(page.chatApi.createChat).toHaveBeenCalledExactlyOnceWith({ recipientId: 'katherine' });
    });
  });

  describe('favorites', () => {
    const FAVORITE = { ...ADA, favoritedAt: '2026-01-01T10:00:00' };

    it('marks the open chat as a favorite, also in the list', async () => {
      await open();
      await page.openChat('Ada Lovelace');
      const answer = new Subject<ChatFavoriteResponse>();
      page.chatApi.setFavorite.mockReturnValueOnce(answer);
      await page.click('Add to favorites');

      expect(isFavorite()).toBe(true);
      expect(page.button('Remove from favorites').disabled).toBe(true);
      expect(page.chatApi.setFavorite).toHaveBeenCalledExactlyOnceWith({ chatId: 'chat-1', body: { favorite: true } });

      answer.next({ favoritedAt: '2026-01-02T10:00:00' });
      await page.settle();
      expect(isFavorite()).toBe(true);
      expect(page.button('Remove from favorites').disabled).toBe(false);
      await page.click(page.filter('Favorites'));
      expect(page.chatNames).toEqual(['Ada Lovelace']);
    });

    it('keeps an unfavorited chat open while removing it from Favorites', async () => {
      await open({ chats: [FAVORITE, ALAN] });
      await page.click(page.filter('Favorites'));
      expect(page.chatNames).toEqual(['Ada Lovelace']);

      await page.openChat('Ada Lovelace');
      await page.click('Remove from favorites');
      expect(page.chatApi.setFavorite).toHaveBeenCalledExactlyOnceWith({ chatId: 'chat-1', body: { favorite: false } });
      expect(page.openChatName).toBe('Ada Lovelace');
      expect(page.chatNames).toEqual([]);
      expect(isFavorite()).toBe(false);
    });

    it('takes the star back when the request fails', async () => {
      await open();
      await page.openChat('Ada Lovelace');
      page.chatApi.setFavorite.mockReturnValueOnce(throwError(() => new Error('fail')));
      await page.click('Add to favorites');

      expect(isFavorite()).toBe(false);
      expect(page.button('Add to favorites').disabled).toBe(false);
      expect(page.toast.error).toHaveBeenCalledExactlyOnceWith('Could not update favorite. Try again.');
      await page.click(page.filter('Favorites'));
      expect(page.chatNames).toEqual([]);
    });

    it('keeps the star when removing it fails', async () => {
      await open({ chats: [FAVORITE, ALAN] });
      await page.openChat('Ada Lovelace');
      page.chatApi.setFavorite.mockReturnValueOnce(throwError(() => new Error('fail')));
      await page.click('Remove from favorites');

      expect(isFavorite()).toBe(true);
      await page.click(page.filter('Favorites'));
      expect(page.chatNames).toEqual(['Ada Lovelace']);
    });

    it('stars its own chat when the answer arrives after opening another one', async () => {
      await open();
      const answer = new Subject<ChatFavoriteResponse>();
      page.chatApi.setFavorite.mockReturnValueOnce(answer);
      await page.openChat('Ada Lovelace');
      await page.click('Add to favorites');
      await page.openChat('Alan Turing');
      answer.next({ favoritedAt: '2026-01-02T10:00:00' });
      await page.settle();

      expect(isFavorite()).toBe(false);
      await page.click(page.filter('Favorites'));
      expect(page.chatNames).toEqual(['Ada Lovelace']);
    });

    it('keeps the star when an existing favorite is opened from the contact list', async () => {
      await open({ chats: [FAVORITE, ALAN] });
      page.chatApi.createChat.mockReturnValueOnce(of({ response: 'chat-1' }));
      await page.click('Start a new conversation');
      await page.openChat('Katherine Johnson');

      expect(isFavorite()).toBe(true);
      expect(page.chatNames).toHaveLength(2);
    });
  });
});
