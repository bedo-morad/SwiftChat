import { Subject } from 'rxjs';

import { MessageResponse } from '../../services/models/message-response';
import { StringResponse } from '../../services/models/string-response';
import { place } from './layout.testing';
import { closePage, MainPage, openPage } from './main.testing';
import { mine, theirImage, theirs } from './test-data.testing';

vi.mock('sockjs-client', () => ({ default: vi.fn() }));

describe('Main page on phones', () => {
  let page: MainPage;
  let startLength: number;

  beforeEach(async () => {
    page = await openPage({
      phone: true,
      messages: { 'chat-1': [mine(11, 'mine'), theirs(12, 'theirs'), theirImage(41)] },
    });
    startLength = page.history.length;
  });

  afterEach(() => closePage(page));

  // Going back takes effect a moment later.
  const open = async (name: string) => {
    await page.openChat(name);
    await page.settle(10);
  };
  const goBack = async () => {
    await page.click('Back to conversations');
    await page.settle(10);
  };
  const isListShown = () => page.find('.chat-panel') === null;
  const heading = () => page.get('.chat-header h2');
  /** The entries that the app has added, and how many of them Back would go through. */
  const addedEntries = () => page.history.length - startLength;
  async function backsToLeave(): Promise<number> {
    let backs = 0;
    while (!page.history.leftApp && backs < 10) {
      await page.browserBack();
      backs++;
    }
    return backs;
  }

  it('opens a chat with a back button, focuses its name and adds one history entry', async () => {
    await open('Ada Lovelace');
    expect(isListShown()).toBe(false);
    expect(page.findButton('Back to conversations')).toBeDefined();
    expect(document.activeElement).toBe(heading());
    expect(addedEntries()).toBe(1);
  });

  it('returns to the list with the back button, focuses the chat and takes the entry back', async () => {
    await open('Alan Turing');
    await goBack();
    expect(isListShown()).toBe(true);
    expect(document.activeElement).toBe(page.chatRow('Alan Turing'));
    expect(await backsToLeave()).toBe(1);
  });

  it('returns to the list with the browser Back, and does not open the chat again with Forward', async () => {
    await open('Alan Turing');
    await page.browserBack();
    expect(isListShown()).toBe(true);
    expect(document.activeElement).toBe(page.chatRow('Alan Turing'));

    page.messageApi.setMessagesToSeen.mockClear();
    page.history.forward();
    await page.settle(10);
    expect(isListShown()).toBe(true);
    expect(page.seenRequests).toEqual([]);
    expect(await backsToLeave()).toBe(1);
  });

  describe('after a reload', () => {
    beforeEach(() => {
      const stored = new Map<string, string>();
      vi.stubGlobal('sessionStorage', {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => stored.set(key, value),
        removeItem: (key: string) => stored.delete(key),
      });
      vi.stubGlobal('navigation', page.history.navigation);
      page.history.replaceState({ list: true });
    });

    /** Reloads on an entry whose state the sign-in redirect dropped. */
    async function reload(): Promise<void> {
      page.history.replaceState(null);
      page.messageApi.setMessagesToSeen.mockClear();
      await page.reload();
      await page.settle(10);
    }

    async function openWithQuestion(): Promise<void> {
      await open('Ada Lovelace');
      await page.choose('Delete', 'mine');
      await page.settle(10);
    }

    it.each([
      ['a chat', false],
      ['a chat and a dialog', true],
    ])('goes back to the list entry left under %s, once', async (_, withDialog) => {
      await openWithQuestion();
      if (!withDialog) {
        await page.browserBack();
      }
      const go = vi.spyOn(page.history, 'go');
      await reload();
      expect(go).toHaveBeenCalledExactlyOnceWith(withDialog ? -2 : -1);
      expect(page.history.state).toMatchObject({ list: true });
      expect(isListShown()).toBe(true);
      expect(page.seenRequests).toEqual([]);

      // A page load at the list entry must not go back further.
      await page.reload();
      await page.settle(10);
      expect(go).toHaveBeenCalledOnce();
    });

    it('goes nowhere when the list entry is not listed, as in another tab or after another site', async () => {
      await openWithQuestion();
      vi.spyOn(page.history.navigation, 'entries').mockReturnValue([{ key: 'other', index: 0 }]);
      const go = vi.spyOn(page.history, 'go');
      await reload();
      expect(go).not.toHaveBeenCalled();
    });

    it('goes nowhere once the list was showing again', async () => {
      await open('Ada Lovelace');
      await page.browserBack();
      page.history.pushState(null);
      const go = vi.spyOn(page.history, 'go');
      await reload();
      expect(go).not.toHaveBeenCalled();
    });

    it('never opens a chat from an old entry without the Navigation API', async () => {
      await openWithQuestion();
      vi.stubGlobal('navigation', undefined);
      await reload();
      await page.browserBack();
      expect(isListShown()).toBe(true);
      expect(page.seenRequests).toEqual([]);
      expect(page.history.state).toMatchObject({ list: true });
    });
  });

  it('does not pile up history entries when chats are opened and closed repeatedly', async () => {
    for (const name of ['Ada Lovelace', 'Alan Turing', 'Ada Lovelace']) {
      await open(name);
      await goBack();
      await open(name);
      await page.browserBack();
    }
    expect(addedEntries()).toBe(1);
    expect(await backsToLeave()).toBe(1);
  });

  it('opens the right chat when it is tapped before going back has finished', async () => {
    await open('Ada Lovelace');
    page.button('Back to conversations').click();
    page.chatRow('Alan Turing').click();
    await page.settle(10);
    expect(page.openChatName).toBe('Alan Turing');
    expect(addedEntries()).toBe(1);
    await page.browserBack();
    expect(isListShown()).toBe(true);
    expect(await backsToLeave()).toBe(1);
  });

  it('counts messages as unread and does not mark them as seen while the list is showing', async () => {
    await open('Ada Lovelace');
    await page.browserBack();
    page.messageApi.setMessagesToSeen.mockClear();
    await page.receiveText('New', 90);
    expect(page.seenRequests).toEqual([]);
    expect(page.unread('Ada Lovelace')).toBe('1');

    await open('Ada Lovelace');
    expect(page.seenRequests).toEqual(['chat-1']);
    expect(page.unread('Ada Lovelace')).toBe('');
  });

  it('closes the editor, the menu and the emoji picker when leaving, and keeps the draft', async () => {
    await open('Ada Lovelace');
    await page.choose('Edit', 'mine');
    await page.toggleMenu('theirs');
    await page.type('draft');
    await page.click('Choose an emoji');
    await page.browserBack();
    await open('Ada Lovelace');

    expect(page.messages).toEqual(['mine', 'theirs', '[image]']);
    expect(page.menuItems).toEqual([]);
    expect(page.find('emoji-mart')).toBeNull();
    expect(page.messageBox.value).toBe('draft');
  });

  it('keeps the unsent text of each chat apart', async () => {
    await open('Ada Lovelace');
    await page.type('for Ada');
    await goBack();
    await open('Alan Turing');
    expect(page.messageBox.value).toBe('');
    await goBack();
    await open('Ada Lovelace');
    expect(page.messageBox.value).toBe('for Ada');
  });

  it('puts a text that could not be sent back in its chat, also when that was closed meanwhile', async () => {
    const answer = new Subject<MessageResponse>();
    page.messageApi.saveMessage.mockReturnValueOnce(answer);
    await open('Ada Lovelace');
    await page.send('on my way');
    await goBack();
    answer.error({ status: 500 });
    await open('Ada Lovelace');
    expect(page.messageBox.value).toBe('on my way');
  });

  it('still shows a text that is being sent when its chat is opened again', async () => {
    const answer = new Subject<MessageResponse>();
    page.messageApi.saveMessage.mockReturnValueOnce(answer);
    await open('Ada Lovelace');
    await page.send('on my way');
    await goBack();
    await open('Ada Lovelace');
    expect(page.messages).toEqual(['mine', 'theirs', '[image]', 'on my way']);
    expect(page.find('[aria-label="Sending"]')).not.toBeNull();
    answer.next({ id: 77 });
    await page.settle();
    expect(page.messages).toEqual(['mine', 'theirs', '[image]', 'on my way']);
    expect(page.find('[aria-label="Sending"]')).toBeNull();
  });

  it('stops a recording when leaving, without sending it', async () => {
    await open('Ada Lovelace');
    await page.click('Record a voice message');
    expect(page.microphone.isOn).toBe(true);
    await page.browserBack();
    await page.settle(1000);
    expect(page.microphone.isOn).toBe(false);
    expect(page.messageApi.uploadMessage).not.toHaveBeenCalled();
    await open('Ada Lovelace');
    expect(page.find('.recording-bar')).toBeNull();
  });

  it('still sends a voice message when leaving before the recorder has stopped', async () => {
    await open('Ada Lovelace');
    await page.click('Record a voice message');
    page.button('Send voice message').click();
    await goBack();
    expect(page.messageApi.uploadMessage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ chatId: 'chat-1' }));
    expect(page.microphone.isOn).toBe(false);
    expect(page.preview('Ada Lovelace')).toBe('Voice message');
  });

  it('releases the local copy of a sent voice message when leaving', async () => {
    await open('Ada Lovelace');
    await page.click('Record a voice message');
    await page.click('Send voice message');
    await page.browserBack();
    expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:1');
  });

  it('updates the preview of a message whose answer arrives after going back', async () => {
    const answer = new Subject<MessageResponse>();
    page.messageApi.saveMessage.mockReturnValueOnce(answer);
    await open('Ada Lovelace');
    await page.send('On my way');
    await page.browserBack();
    answer.next({ id: 77 });
    await page.settle();
    expect(page.preview('Ada Lovelace')).toBe('On my way');
    expect(isListShown()).toBe(true);
    await open('Ada Lovelace');
    expect(page.messageBox.value).toBe('');
  });

  it('opens the taller phone menu above when it does not fit below', async () => {
    await open('Ada Lovelace');
    place(page.get('.message-stream'), 0, 600);
    for (const [spaceBelow, above] of [[169, true], [170, false]] as const) {
      place(page.message('mine').querySelector<HTMLElement>('.message-bubble')!, 380, 600 - spaceBelow);
      await page.toggleMenu('mine');
      expect(page.get('[role="menu"]').classList.contains('menu-above')).toBe(above);
      await page.toggleMenu('mine');
    }
  });

  it('closes the image viewer, then the chat, with the browser Back', async () => {
    await open('Ada Lovelace');
    await page.imageLoads(41);
    const image = page.message(41).querySelector('button')!;
    await page.click(image);
    expect(page.find('dialog.viewer')).not.toBeNull();

    await page.browserBack();
    expect(page.find('dialog.viewer')).toBeNull();
    expect(isListShown()).toBe(false);
    expect(document.activeElement).toBe(image);
    await page.browserBack();
    expect(isListShown()).toBe(true);
  });

  it('closes the delete question with the browser Back, or takes its entry back when cancelled', async () => {
    await open('Ada Lovelace');
    await page.choose('Delete', 'mine');
    await page.browserBack();
    expect(page.find('.delete-modal')).toBeNull();
    expect(isListShown()).toBe(false);

    await page.choose('Delete', 'mine');
    await page.click('Cancel');
    await page.settle(10);
    await page.browserBack();
    expect(isListShown()).toBe(true);
    expect(page.messageApi.deleteMessage).not.toHaveBeenCalled();
  });

  it('closes the contact list with the browser Back, and returns to the list from a new chat', async () => {
    await page.click('Start a new conversation');
    await page.browserBack();
    expect(page.chatNames).toEqual(['Ada Lovelace', 'Alan Turing']);
    expect(document.activeElement).toBe(page.button('Start a new conversation'));

    await page.click('Start a new conversation');
    await open('Katherine Johnson');
    expect(page.openChatName).toBe('Katherine Johnson');
    expect(addedEntries()).toBe(1);
    await page.browserBack();
    expect(isListShown()).toBe(true);
    expect(page.findButton('Start a new conversation')).toBeDefined();
  });

  it('does not open a new chat whose answer arrives after the contact list was closed', async () => {
    const answer = new Subject<StringResponse>();
    page.chatApi.createChat.mockReturnValueOnce(answer);
    await page.click('Start a new conversation');
    await page.openChat('Katherine Johnson');
    await page.browserBack();
    answer.next({ response: 'created-chat' });
    await page.settle(10);
    expect(isListShown()).toBe(true);
  });

  it('keeps the open chat when the window crosses the phone width in both directions', async () => {
    await open('Ada Lovelace');
    const box = page.messageBox;
    await page.type('draft');

    await page.resize(false);
    await page.settle(10);
    expect(document.activeElement).toBe(heading());
    await page.resize(true);
    page.button('Back to conversations').focus();
    await page.resize(false);
    await page.settle(10);
    expect(document.activeElement).toBe(heading());
    expect(page.findButton('Back to conversations')).toBeUndefined();

    page.chatRow('Ada Lovelace').focus();
    await page.resize(true);
    expect(document.activeElement).toBe(heading());
    expect(page.messageBox).toBe(box);
    expect(box.value).toBe('draft');
    expect(addedEntries()).toBe(1);

    await page.browserBack();
    expect(isListShown()).toBe(true);
  });

  it('adds no history entry and no back button in wider windows', async () => {
    await page.resize(false);
    await open('Ada Lovelace');
    expect(page.findButton('Back to conversations')).toBeUndefined();
    expect(addedEntries()).toBe(0);
  });

  it('shows whole previews on phones and shortened ones in wider windows', async () => {
    await page.receiveText('A message longer than twenty characters', 90);
    expect(page.preview('Ada Lovelace')).toBe('A message longer than twenty characters');
    await page.resize(false);
    expect(page.preview('Ada Lovelace')).toBe('A message longer ...');
  });
});
