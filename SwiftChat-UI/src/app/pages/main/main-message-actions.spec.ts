import { of, Subject, throwError } from 'rxjs';

import { MessageResponse } from '../../services/models/message-response';
import { place, scrollUp } from './layout.testing';
import { closePage, MainPage, openPage, textOf } from './main.testing';
import { mine, myImage, myVoice, theirs } from './test-data.testing';

vi.mock('sockjs-client', () => ({ default: vi.fn() }));

describe('Main page: message actions', () => {
  let page: MainPage;

  async function openWith(...messages: MessageResponse[]): Promise<void> {
    page = await openPage({ messages: { 'chat-1': messages } });
    await page.openChat('Ada Lovelace');
  }

  afterEach(() => closePage(page));

  describe('menu', () => {
    const OWN = ['Edit', 'Pin', 'Delete'];
    const menu = () => page.get('[role="menu"]');

    it('opens and closes from the button on every message, one at a time', async () => {
      await openWith(mine(11, 'mine'), theirs(12, 'theirs'));
      const trigger = () => page.message('mine').querySelector('[aria-label="Message actions"]')!;

      await page.toggleMenu('mine');
      expect(page.menuItems).toEqual(OWN);
      expect(trigger().getAttribute('aria-expanded')).toBe('true');
      expect(menu().querySelectorAll('.message-menu-divider')).toHaveLength(2);
      await page.toggleMenu('theirs');
      expect(page.menuItems).toEqual(['Pin']);
      expect(trigger().getAttribute('aria-expanded')).toBe('false');
      await page.toggleMenu('theirs');
      expect(page.menuItems).toEqual([]);
    });

    it('closes with Escape and with a click on the conversation', async () => {
      await openWith(mine(11, 'mine'));
      await page.toggleMenu('mine');
      await page.press('Escape', menu());
      expect(page.menuItems).toEqual([]);

      await page.toggleMenu('mine');
      await page.click(page.get('.message-stream'));
      expect(page.menuItems).toEqual([]);
    });

    it('offers Edit only for own text messages, and Delete only for own messages', async () => {
      await openWith(mine(11, 'mine'), myImage(21), myVoice(22), theirs(12, 'theirs'));
      for (const [id, items] of [[21, ['Pin', 'Delete']], [22, ['Pin', 'Delete']], [11, OWN], [12, ['Pin']]] as const) {
        await page.toggleMenu(id);
        expect(page.menuItems).toEqual(items);
      }
    });

    it('is anchored left on received messages and right on own ones', async () => {
      await openWith(mine(11, 'mine'), theirs(12, 'theirs'));
      await page.toggleMenu('theirs');
      expect(menu().classList).toContain('menu-left');
      await page.toggleMenu('mine');
      expect(menu().classList).not.toContain('menu-left');
    });

    it('opens below, or above when its items do not fit below', async () => {
      await openWith(mine(11, 'mine'), myImage(21), theirs(12, 'theirs'));
      const isAbove = async (id: number, spaceBelow: number) => {
        place(page.message(id).querySelector<HTMLElement>('.message-bubble')!, 400, 1000 - spaceBelow);
        await page.toggleMenu(id);
        const above = menu().classList.contains('menu-above');
        await page.toggleMenu(id);
        return above;
      };
      await page.toggleMenu('mine');
      expect(menu().classList).not.toContain('menu-above');
      await page.toggleMenu('mine');

      place(page.get('.message-stream'), 0, 1000);
      expect(await isAbove(11, 200)).toBe(false);
      expect(await isAbove(11, 80)).toBe(true);
      expect(await isAbove(21, 80)).toBe(true);
      expect(await isAbove(12, 80)).toBe(false);
      expect(await isAbove(11, 10)).toBe(true);
      expect(await isAbove(21, 10)).toBe(true);
      expect(await isAbove(12, 10)).toBe(true);
    });

    it('does not move the conversation', async () => {
      await openWith(mine(11, 'mine'));
      const stream = page.get('.message-stream');
      scrollUp(stream);
      const { scrollTop } = stream;
      await page.toggleMenu('mine');
      expect(stream.scrollTop).toBe(scrollTop);
      await page.toggleMenu('mine');
      expect(stream.scrollTop).toBe(scrollTop);
    });
  });

  describe('delete', () => {
    beforeEach(() => openWith(mine(11, 'mine'), theirs(12, 'theirs')));

    const question = () => page.find('.delete-modal');

    it('asks first, without repeating the message, and focuses Cancel', async () => {
      await page.choose('Delete', 'mine');

      expect(question()!.getAttribute('role')).toBe('alertdialog');
      expect(textOf(question())).toContain('Delete this message?');
      expect(textOf(question())).toContain('permanently remove this message for everyone');
      expect(textOf(question())).not.toContain('mine');
      expect(Array.from(question()!.querySelectorAll('button'), textOf)).toEqual(['Cancel', 'Delete']);
      expect(textOf(document.activeElement)).toBe('Cancel');
      expect(page.menuItems).toEqual([]);
    });

    it('removes the message at once and reloads the chat list when it is done', async () => {
      const answer = new Subject<void>();
      page.messageApi.deleteMessage.mockReturnValueOnce(answer);
      page.chatApi.getChatsByRecipientId.mockClear();
      await page.deleteMessage('mine');

      expect(page.messageApi.deleteMessage).toHaveBeenCalledExactlyOnceWith({ messageId: 11 });
      expect(page.messages).toEqual(['theirs']);
      expect(question()).toBeNull();
      expect(page.chatApi.getChatsByRecipientId).not.toHaveBeenCalled();
      answer.next();
      expect(page.chatApi.getChatsByRecipientId).toHaveBeenCalledOnce();
    });

    it('does nothing after Cancel, Escape or a click beside the question', async () => {
      const waysOut = [
        () => page.click('Cancel'),
        () => page.press('Escape'),
        () => page.click(page.get('.delete-modal-backdrop')),
      ];
      for (const leave of waysOut) {
        await page.choose('Delete', 'mine');
        await page.click(question()!);
        expect(question()).not.toBeNull();
        await leave();
        expect(question()).toBeNull();
      }
      expect(page.messageApi.deleteMessage).not.toHaveBeenCalled();
      expect(page.messages).toEqual(['mine', 'theirs']);
    });

    it('puts the message back in its place when it fails', async () => {
      const answer = new Subject<void>();
      page.messageApi.deleteMessage.mockReturnValueOnce(answer);
      await page.deleteMessage('mine');
      await page.receiveText('news', 55);
      answer.error({ status: 500 });
      await page.settle();

      expect(page.messages).toEqual(['mine', 'theirs', 'news']);
      expect(page.toast.error).toHaveBeenCalledExactlyOnceWith('Could not delete message. Try again.');
    });

    it('keeps the message after a failed delete when the messages are loaded again', async () => {
      page.messageApi.deleteMessage.mockReturnValueOnce(throwError(() => ({ status: 500 })));
      await page.deleteMessage('mine');
      await page.reconnect();
      expect(page.messages).toEqual(['mine', 'theirs']);
    });

    it('says so when it fails after opening another chat, without adding the message there', async () => {
      const answer = new Subject<void>();
      page.messageApi.deleteMessage.mockReturnValueOnce(answer);
      await page.deleteMessage('mine');
      await page.openChat('Alan Turing');
      answer.error({ status: 500 });
      await page.settle();
      expect(page.messages).toEqual([]);
      expect(page.toast.error).toHaveBeenCalledExactlyOnceWith('Could not delete message. Try again.');
    });

    it('treats a 404 as already gone', async () => {
      page.messageApi.deleteMessage.mockReturnValueOnce(throwError(() => ({ status: 404 })));
      await page.deleteMessage('mine');
      expect(page.messages).toEqual(['theirs']);
      expect(page.toast.error).not.toHaveBeenCalled();
    });
  });

  describe('edit', () => {
    beforeEach(() => openWith(mine(11, 'first'), mine(13, 'second')));

    /** Opens the editor of a message and replaces its text. */
    async function draft(message: string, text: string): Promise<void> {
      await page.choose('Edit', message);
      await page.type(text, page.editor);
    }

    it('shows the text, selected, in a focused editor in place of the message', async () => {
      await page.choose('Edit', 'first');

      expect(page.messages).toEqual(['[editor]', 'second']);
      expect(page.editor.value).toBe('first');
      expect(page.editor.placeholder).toBe('Edit message…');
      expect(document.activeElement).toBe(page.editor);
      expect([page.editor.selectionStart, page.editor.selectionEnd]).toEqual([0, 'first'.length]);
      expect(page.text('.message-editor-label')).toBe('EDITING');
      expect(page.message(11).querySelector('[aria-label="Message actions"], time')).toBeNull();
      expect(page.button('Cancel')).toBeTruthy();
      expect(page.button('Save')).toBeTruthy();
    });

    it('saves the new text and marks the message as edited', async () => {
      await draft('first', 'updated');
      await page.click('Save');

      expect(page.messageApi.editMessage).toHaveBeenCalledExactlyOnceWith({ messageId: 11, body: { content: 'updated' } });
      expect(page.messages).toEqual(['updated', 'second']);
      expect(textOf(page.message('updated').querySelector('.message-meta'))).toBe('edited ·10:00');
      expect(page.preview('Ada Lovelace')).toBe('Hello');
    });

    it('shows the text as the server saved it', async () => {
      page.messageApi.editMessage.mockReturnValueOnce(of({ id: 11, content: 'updated', editedAt: '2026-01-01T11:30:00' }));
      await draft('first', 'updated  ');
      await page.click('Save');
      expect(page.message(11).querySelector('.message-content')!.textContent).toBe('updated');
    });

    it('updates the chat list when the last message was edited', async () => {
      await draft('second', 'updated preview');
      await page.click('Save');
      expect(page.preview('Ada Lovelace')).toBe('updated preview');
    });

    it('keeps the time of the last message in the chat list when it is edited', async () => {
      await draft('second', 'updated');
      await page.click('Save');
      expect(page.preview('Ada Lovelace')).toBe('updated');
      expect(page.listTime('Ada Lovelace')).toBe('10:00');
    });

    it('saves with Enter, but not with Shift and Enter', async () => {
      await draft('first', 'via enter');
      expect((await page.press('Enter', page.editor, { shiftKey: true })).defaultPrevented).toBe(false);
      expect(page.messageApi.editMessage).not.toHaveBeenCalled();
      expect((await page.press('Enter', page.editor)).defaultPrevented).toBe(true);
      expect(page.messages).toEqual(['via enter', 'second']);
    });

    it('drops the draft on Cancel and on Escape', async () => {
      for (const leave of [() => page.click('Cancel'), () => page.press('Escape', page.editor)]) {
        await draft('first', 'discarded');
        await leave();
        expect(page.messages).toEqual(['first', 'second']);
      }
      await page.choose('Edit', 'first');
      expect(page.editor.value).toBe('first');
      expect(page.messageApi.editMessage).not.toHaveBeenCalled();
    });

    it('does not save a blank text', async () => {
      await draft('first', '   ');
      expect(page.button('Save').disabled).toBe(true);
      await page.press('Enter', page.editor);
      expect(page.messageApi.editMessage).not.toHaveBeenCalled();
      expect(page.messages).toEqual(['[editor]', 'second']);
    });

    it('closes without a request when nothing was changed', async () => {
      await page.choose('Edit', 'first');
      await page.click('Save');
      expect(page.messageApi.editMessage).not.toHaveBeenCalled();
      expect(page.messages).toEqual(['first', 'second']);
      expect(textOf(page.message('first'))).not.toContain('edited');
    });

    it('saves once, and cannot be cancelled while saving', async () => {
      const answer = new Subject<MessageResponse>();
      page.messageApi.editMessage.mockReturnValueOnce(answer);
      await draft('first', 'updated');
      await page.click('Save');
      expect(page.button('Save').disabled).toBe(true);
      expect(page.button('Cancel').disabled).toBe(true);
      await page.press('Enter', page.editor);
      await page.press('Escape', page.editor);

      expect(page.messageApi.editMessage).toHaveBeenCalledOnce();
      expect(page.messages).toEqual(['[editor]', 'second']);
      answer.next({ id: 11, content: 'updated', editedAt: '2026-01-01T11:30:00' });
      await page.settle();
      expect(page.messages).toEqual(['updated', 'second']);
    });

    it('keeps the editor and the draft when saving fails', async () => {
      page.messageApi.editMessage.mockReturnValueOnce(throwError(() => ({ status: 500 })));
      await draft('first', 'unsaved');
      await page.click('Save');

      expect(page.editor.value).toBe('unsaved');
      expect(page.button('Save').disabled).toBe(false);
      expect(page.toast.error).toHaveBeenCalledExactlyOnceWith('Could not edit message. Try again.');
      await page.click('Cancel');
      expect(page.messages).toEqual(['first', 'second']);
    });

    it('closes when another chat is opened', async () => {
      await page.choose('Edit', 'first');
      await page.openChat('Alan Turing');
      expect(page.find('.message-editor')).toBeNull();
      await page.openChat('Ada Lovelace');
      expect(page.messages).toEqual(['first', 'second']);
    });

    it('closes, like the menu, when the open chat is selected again', async () => {
      await page.choose('Edit', 'first');
      await page.toggleMenu('second');
      await page.openChat('Ada Lovelace');
      expect(page.messages).toEqual(['first', 'second']);
      expect(page.menuItems).toEqual([]);
    });

    it('stays open when it is clicked, which closes the menu of another message', async () => {
      await draft('first', 'draft');
      await page.toggleMenu('second');
      await page.click(page.editor);
      expect(page.editor.value).toBe('draft');
      expect(page.menuItems).toEqual([]);
    });

    it('is possible again after switching chats while saving', async () => {
      page.messageApi.editMessage.mockReturnValueOnce(new Subject());
      await draft('first', 'updated');
      await page.click('Save');
      await page.openChat('Alan Turing');
      await page.openChat('Ada Lovelace');
      await draft('first', 'second try');
      await page.click('Save');
      expect(page.messages).toEqual(['second try', 'second']);
    });

    it('keeps a second editor open when saving the first message finishes', async () => {
      const answer = new Subject<MessageResponse>();
      page.messageApi.editMessage.mockReturnValueOnce(answer);
      await draft('first', 'first updated');
      await page.click('Save');
      await draft('second', 'second draft');

      answer.next({ id: 11, content: 'first updated', editedAt: '2026-01-01T11:30:00' });
      await page.settle();
      expect(page.messages).toEqual(['first updated', '[editor]']);
      expect(page.editor.value).toBe('second draft');
      await page.click('Cancel');
      expect(page.messages).toEqual(['first updated', 'second']);
    });
  });
});
