import { Observable, Subject, throwError } from 'rxjs';

import { MessageResponse } from '../../services/models/message-response';
import { END, scrollUp } from './layout.testing';
import { closePage, MainPage, openPage, textOf } from './main.testing';

vi.mock('sockjs-client', () => ({ default: vi.fn() }));

describe('Main page: composer', () => {
  let page: MainPage;

  beforeEach(async () => {
    page = await openPage();
    await page.openChat('Ada Lovelace');
  });

  afterEach(() => closePage(page));

  /** Holds back the next answer to a request. Call the result to send it. */
  function answerTo(
    request: { mockReturnValueOnce(answer: Observable<MessageResponse>): unknown },
  ): (id: number) => Promise<void> {
    const answer = new Subject<MessageResponse>();
    request.mockReturnValueOnce(answer);
    return id => {
      answer.next({ id });
      return page.settle();
    };
  }

  /** Lets promises finish. Rendering waits for a timer, and those stand still. */
  async function withoutRendering(): Promise<void> {
    for (let i = 0; i < 20; i++) {
      await Promise.resolve();
    }
  }

  describe('text', () => {
    it.each([
      ['the button', () => page.click('Send message')],
      ['Enter', () => page.press('Enter', page.messageBox)],
    ])('is sent with %s, then shown in the conversation and in the list', async (_, send) => {
      await page.type('on my way');
      await send();

      expect(page.messageApi.saveMessage).toHaveBeenCalledExactlyOnceWith({
        body: { chatId: 'chat-1', senderId: 'me', recipientId: 'ada', content: 'on my way', messageType: 'TEXT' },
      });
      expect(page.messages).toEqual(['mine', 'theirs', 'on my way']);
      const message = page.message('on my way');
      expect(message.classList).toContain('self-message');
      expect(message.querySelector('[aria-label="Sent"]')).not.toBeNull();
      expect(textOf(message.querySelector('time'))).toBe('12:00');
      expect(page.preview('Ada Lovelace')).toBe('on my way');
      expect(page.listTime('Ada Lovelace')).toBe('12:00');
      expect(page.preview('Alan Turing')).toBe('Hi');
      expect(page.messageBox.value).toBe('');
      expect(page.findButton('Send message')).toBeUndefined();
    });

    it('shows at once with a clock, which becomes the check mark without moving anything', async () => {
      const answer = answerTo(page.messageApi.saveMessage);
      await page.send('on my way');
      const message = page.message('on my way');
      expect(message.querySelector('[aria-label="Sending"]')).not.toBeNull();
      expect(message.querySelector('[aria-label="Sent"], [aria-label="Message actions"]')).toBeNull();
      expect(page.preview('Ada Lovelace')).toBe('Hello');

      const stream = page.get('.message-stream');
      scrollUp(stream);
      const { scrollTop } = stream;
      await answer(77);
      expect(page.message('on my way')).toBe(message);
      expect(message.querySelector('[aria-label="Sending"]')).toBeNull();
      expect(message.querySelector('[aria-label="Sent"]')).not.toBeNull();
      expect(message.querySelector('[aria-label="Message actions"]')).not.toBeNull();
      expect(stream.scrollTop).toBe(scrollTop);
      expect(page.preview('Ada Lovelace')).toBe('on my way');
    });

    it('scrolls to the sent message', async () => {
      const stream = page.get('.message-stream');
      scrollUp(stream);
      await page.send('on my way');
      expect(stream.scrollTop).toBe(END);
    });

    it('goes to the other person in a chat that they started', async () => {
      await page.openChat('Alan Turing');
      await page.send('hello');
      expect(page.messageApi.saveMessage).toHaveBeenCalledExactlyOnceWith({
        body: { chatId: 'chat-2', senderId: 'me', recipientId: 'alan', content: 'hello', messageType: 'TEXT' },
      });
      expect(page.message('hello').classList).toContain('self-message');
    });

    it('can be deleted right after it was sent', async () => {
      await page.send('oops');
      await page.deleteMessage('oops');
      expect(page.messageApi.deleteMessage).toHaveBeenCalledExactlyOnceWith({ messageId: 77 });
    });

    it('is not sent when the box is empty, which offers a voice message instead', async () => {
      await page.press('Enter', page.messageBox);
      expect(page.messageApi.saveMessage).not.toHaveBeenCalled();
      expect(page.findButton('Send message')).toBeUndefined();
      expect(page.findButton('Record a voice message')).toBeDefined();
      await page.type('a');
      expect(page.findButton('Record a voice message')).toBeUndefined();
    });

    it('is not sent when it is only whitespace, which offers a voice message too', async () => {
      await page.type(' \t ');
      await page.press('Enter', page.messageBox);
      expect(page.messageApi.saveMessage).not.toHaveBeenCalled();
      expect(page.findButton('Send message')).toBeUndefined();
      expect(page.findButton('Record a voice message')).toBeDefined();
    });

    it('is sent exactly as typed', async () => {
      await page.send('  on my   way ');
      expect(page.messageApi.saveMessage.mock.lastCall![0].body.content).toBe('  on my   way ');
    });

    it('is not sent by other keys', async () => {
      await page.type('on my way');
      await page.press('a', page.messageBox);
      expect(page.messageApi.saveMessage).not.toHaveBeenCalled();
    });

    it.each([
      ['while that is open', { isComposing: true }],
      ['when Safari has just closed it', { isComposing: false }],
    ])('is not sent by the Enter that accepts a suggestion of an input method, %s', async (_, init) => {
      await page.type('こんにちは');
      await page.press('Enter', page.messageBox, { keyCode: 229, ...init });
      expect(page.messageApi.saveMessage).not.toHaveBeenCalled();
      expect(page.messageBox.value).toBe('こんにちは');
      await page.press('Enter', page.messageBox);
      expect(page.messageApi.saveMessage).toHaveBeenCalledOnce();
    });

    it('is sent by the Enter of an Android keyboard, which may still be composing the last word', async () => {
      await page.type('on my way');
      await page.press('Enter', page.messageBox, { keyCode: 13, isComposing: true });
      expect(page.messageApi.saveMessage).toHaveBeenCalledOnce();
      expect(page.messageBox.value).toBe('');
    });

    it('is listed once when its live event arrives before the answer', async () => {
      const answer = answerTo(page.messageApi.saveMessage);
      await page.send('on my way');
      await page.receiveText('on my way', 77);
      await answer(77);
      expect(page.messages).toEqual(['mine', 'theirs', 'on my way']);
    });

    it('updates only the list when its chat is no longer open by the time of the answer', async () => {
      const answer = answerTo(page.messageApi.saveMessage);
      await page.send('on my way');
      await page.openChat('Alan Turing');
      await answer(77);

      expect(page.openChatName).toBe('Alan Turing');
      expect(page.messages).toEqual([]);
      expect(page.messageBox.value).toBe('');
      expect(page.preview('Ada Lovelace')).toBe('on my way');
      expect(page.preview('Alan Turing')).toBe('Hi');
    });

    it('typed in the next chat stays when the answer for the last one arrives', async () => {
      const answer = answerTo(page.messageApi.saveMessage);
      await page.send('on my way');
      await page.openChat('Alan Turing');
      await page.type('hello Alan');
      await answer(77);
      expect(page.messageBox.value).toBe('hello Alan');
    });
  });

  describe('while a text is being sent', () => {
    const sentTexts = () => page.messageApi.saveMessage.mock.calls.map(([{ body }]) => body.content);

    it('the box is empty, and a second Enter sends nothing', async () => {
      const answer = answerTo(page.messageApi.saveMessage);
      await page.type('hello');
      await page.press('Enter', page.messageBox);
      expect(page.messageBox.value).toBe('');
      await page.press('Enter', page.messageBox);
      await answer(77);
      expect(sentTexts()).toEqual(['hello']);
      expect(page.messages).toEqual(['mine', 'theirs', 'hello']);
    });

    it('what is typed stays, and can be sent, but only after the first text has arrived', async () => {
      const first = answerTo(page.messageApi.saveMessage);
      const second = answerTo(page.messageApi.saveMessage);
      await page.send('first');
      await page.send('second');
      await page.type('third');
      expect(sentTexts()).toEqual(['first']);

      await first(77);
      expect(sentTexts()).toEqual(['first', 'second']);
      expect(page.messageBox.value).toBe('third');
      await second(78);
      expect(page.messages).toEqual(['mine', 'theirs', 'first', 'second']);
      expect(page.messageBox.value).toBe('third');
    });

    it('an emoji can be added to the next one', async () => {
      const answer = answerTo(page.messageApi.saveMessage);
      await page.send('hello');
      await page.click('Choose an emoji');
      await page.click(page.get('emoji-mart [aria-label$=", smile"]'));
      await answer(77);
      expect(page.messageBox.value).toBe('😄');
      expect(page.find('emoji-mart')).not.toBeNull();
    });

    it('nothing is mixed up by keys that are pressed before the page is rendered again', async () => {
      const box = page.messageBox;
      const input = (text: string) => {
        box.value += text;
        box.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const enter = () => box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      input('hello');
      enter();
      enter();
      await page.settle();
      expect(box.value).toBe('');

      input('one');
      enter();
      input('two');
      await page.settle();
      expect(box.value).toBe('two');
      expect(sentTexts()).toEqual(['hello', 'one']);
    });

    it('a double click on Send does not hit the microphone button that takes its place', async () => {
      await page.send('hello');
      await page.click('Record a voice message');
      expect(page.microphone.getUserMedia).not.toHaveBeenCalled();

      await page.settle(500);
      await page.click('Record a voice message');
      expect(page.find('.recording-bar')).not.toBeNull();
    });
  });

  describe('text that cannot be sent', () => {
    const fail = () => page.messageApi.saveMessage.mockReturnValueOnce(throwError(() => ({ status: 500 })));
    /** Holds back the next answer to a text. Call the result to let it fail. */
    const failLater = () => {
      const answer = new Subject<MessageResponse>();
      page.messageApi.saveMessage.mockReturnValueOnce(answer);
      return () => {
        answer.error({ status: 500 });
        return page.settle();
      };
    };

    it('comes back in front of what was typed since', async () => {
      const failNow = failLater();
      await page.send('on my way');
      await page.type('see you');
      await failNow();
      expect(page.messageBox.value).toBe('on my way see you');
    });

    it('stays when a key is pressed before the page is rendered again', async () => {
      const answer = new Subject<MessageResponse>();
      page.messageApi.saveMessage.mockReturnValueOnce(answer);
      await page.send('important');
      await page.type('x');
      answer.error({ status: 500 });
      await withoutRendering();
      await page.type(`${page.messageBox.value}y`);
      expect(page.messageBox.value).toBe('important xy');
    });

    it('does not move the cursor away from where the user is typing', async () => {
      const failNow = failLater();
      await page.send('on my way');
      await page.type('see you');
      const box = page.messageBox;
      box.focus();
      box.setSelectionRange(0, 3, 'backward');
      await failNow();
      expect(box.value).toBe('on my way see you');
      expect(box.value.slice(box.selectionStart!, box.selectionEnd!)).toBe('see');
      expect(box.selectionDirection).toBe('backward');
    });

    it('leaves the cursor alone when the user is not in the box', async () => {
      const failNow = failLater();
      await page.send('on my way');
      page.chatRow('Ada Lovelace').focus();
      const select = vi.spyOn(page.messageBox, 'setSelectionRange');
      await failNow();
      expect(page.messageBox.value).toBe('on my way');
      expect(select).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(page.chatRow('Ada Lovelace'));
    });

    it('comes back together with those waiting behind it, in the same order and with one notice', async () => {
      const failNow = failLater();
      await page.send('first');
      await page.send('second');
      await page.send('third');
      await page.type('fourth');
      expect(page.messages).toEqual(['mine', 'theirs', 'first', 'second', 'third']);
      await failNow();
      expect(page.messages).toEqual(['mine', 'theirs']);
      expect(page.messageBox.value).toBe('first second third fourth');
      expect(page.toast.error).toHaveBeenCalledOnce();
      expect(page.messageApi.saveMessage).toHaveBeenCalledOnce();

      await page.click('Send message');
      expect(page.messages.at(-1)).toBe('first second third fourth');
    });

    it('does not move someone who is reading old messages', async () => {
      const failNow = failLater();
      await page.send('on my way');
      const stream = page.get('.message-stream');
      scrollUp(stream);
      const { scrollTop } = stream;
      await failNow();
      expect(page.messages).toEqual(['mine', 'theirs']);
      expect(stream.scrollTop).toBe(scrollTop);
    });

    it('comes back in its own chat when another one is open', async () => {
      const failNow = failLater();
      await page.send('for Ada');
      await page.openChat('Alan Turing');
      await page.type('for Alan');
      await failNow();
      expect(page.messageBox.value).toBe('for Alan');
      expect(page.toast.error).toHaveBeenCalledOnce();
      await page.openChat('Ada Lovelace');
      expect(page.messageBox.value).toBe('for Ada');
    });

    it('is still in the box, and the user is told', async () => {
      fail();
      await page.send(' on my way ');
      expect(page.toast.error).toHaveBeenCalledExactlyOnceWith('Could not send message. Try again.');
      expect(page.messageBox.value).toBe(' on my way ');
      expect(page.messages).toEqual(['mine', 'theirs']);
      expect(page.preview('Ada Lovelace')).toBe('Hello');

      await page.click('Send message');
      expect(page.messages.at(-1)).toBe('on my way');
      expect(page.messageBox.value).toBe('');
    });
  });

  describe('unsent text', () => {
    it('stays in its own chat, without telling anyone that the user is typing', async () => {
      await page.type('for Ada');
      await page.openChat('Alan Turing');
      expect(page.messageBox.value).toBe('');
      expect(page.findButton('Record a voice message')).toBeDefined();
      await page.type('for Alan');
      expect(page.typingSignals).toEqual(['chat-1', 'chat-2']);

      await page.settle(5000);
      await page.openChat('Ada Lovelace');
      expect(page.messageBox.value).toBe('for Ada');
      await page.openChat('Alan Turing');
      expect(page.messageBox.value).toBe('for Alan');
      expect(page.typingSignals).toEqual(['chat-1', 'chat-2']);

      await page.click('Send message');
      await page.openChat('Ada Lovelace');
      expect(page.messageBox.value).toBe('for Ada');
    });

    it('is still there after a voice message', async () => {
      await page.type('hello');
      await page.openChat('Alan Turing');
      await page.click('Record a voice message');
      await page.openChat('Ada Lovelace');
      expect(page.messageBox.value).toBe('hello');
    });

    it('is gone after the page is closed', async () => {
      await page.type('hello');
      await page.reload();
      await page.openChat('Ada Lovelace');
      expect(page.messageBox.value).toBe('');
    });
  });

  it('adds emojis to the text, and closes the picker after sending', async () => {
    await page.type('hi ');
    await page.click('Choose an emoji');
    expect(page.button('Choose an emoji').getAttribute('aria-expanded')).toBe('true');
    await page.click(page.get('emoji-mart [aria-label$=", smile"]'));
    expect(page.messageBox.value).toBe('hi 😄');

    await page.click('Send message');
    expect(page.messages.at(-1)).toBe('hi 😄');
    expect(page.find('emoji-mart')).toBeNull();
    await page.click('Choose an emoji');
    await page.click('Choose an emoji');
    expect(page.find('emoji-mart')).toBeNull();
  });

  it('keeps an emoji when a key is pressed before the page is rendered again', async () => {
    await page.type('hi ');
    await page.click('Choose an emoji');
    page.get('emoji-mart [aria-label$=", smile"]').click();
    await withoutRendering();
    await page.type(`${page.messageBox.value}!`);
    expect(page.messageBox.value).toBe('hi 😄!');
  });

  it('tells the other person that the user is typing when an emoji is added', async () => {
    await page.click('Choose an emoji');
    await page.click(page.get('emoji-mart [aria-label$=", smile"]'));
    expect(page.typingSignals).toEqual(['chat-1']);
  });

  describe('image', () => {
    const GIF = () => new File(['GIF89a'], 'photo.gif', { type: 'image/gif' });
    const UNSUPPORTED = 'Only JPG, PNG, GIF and WebP images can be sent';

    it('is picked with the attach button, which offers only types that can be shown', async () => {
      const input = page.get<HTMLInputElement>('input[type="file"]');
      expect(input.accept).toBe('image/jpeg, image/png, image/gif, image/webp');
      const opened = vi.fn();
      input.addEventListener('click', opened);
      await page.click('Attach a file');
      expect(opened).toHaveBeenCalledOnce();
    });

    it('is uploaded, then shown in the conversation and in the list', async () => {
      const file = GIF();
      await page.attach(file);

      expect(page.messageApi.uploadMessage).toHaveBeenCalledExactlyOnceWith({ chatId: 'chat-1', body: { file } });
      expect(page.messages).toEqual(['mine', 'theirs', '[image]']);
      expect(page.message(78).classList).toContain('self-message');
      expect(page.message(78).querySelector('img')!.src).toBe(`data:image/gif;base64,${btoa('GIF89a')}`);
      expect(page.preview('Ada Lovelace')).toBe('Attachment');
      expect(page.listTime('Ada Lovelace')).toBe('12:00');
      expect(page.preview('Alan Turing')).toBe('Hi');
      expect(page.toast.error).not.toHaveBeenCalled();
    });

    it('can be picked a second time', async () => {
      const input = page.pickFile(GIF());
      await page.settle();
      expect(input.value).toBe('');
    });

    it('is not sent when the file window is closed without a choice', async () => {
      const input = page.get<HTMLInputElement>('input[type="file"]');
      Object.defineProperty(input, 'files', { value: [], configurable: true });
      const failed = vi.fn((event: Event) => event.preventDefault());
      window.addEventListener('error', failed);
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await page.settle(10);
      window.removeEventListener('error', failed);

      expect(failed).not.toHaveBeenCalled();
      expect(page.messageApi.uploadMessage).not.toHaveBeenCalled();
      expect(page.toast.error).not.toHaveBeenCalled();
    });

    it('is refused when it is not really an image', async () => {
      const input = page.pickFile(new File(['<svg/>'], 'photo.png', { type: 'image/png' }));
      await page.settle(10);
      expect(page.toast.error).toHaveBeenCalledExactlyOnceWith(UNSUPPORTED);
      expect(page.messageApi.uploadMessage).not.toHaveBeenCalled();
      expect(page.messages).toEqual(['mine', 'theirs']);
      expect(input.value).toBe('');
    });

    it('can be 50 MB, but not larger', async () => {
      const ofSize = (size: number) => Object.defineProperty(GIF(), 'size', { value: size });
      await page.attach(ofSize(50 * 1024 * 1024 + 1));
      expect(page.messageApi.uploadMessage).not.toHaveBeenCalled();
      expect(page.toast.error).toHaveBeenCalledExactlyOnceWith('Images can be up to 50 MB');

      await page.attach(ofSize(50 * 1024 * 1024));
      expect(page.messageApi.uploadMessage).toHaveBeenCalledOnce();
      expect(page.toast.error).toHaveBeenCalledOnce();
    });

    it.each([
      [400, UNSUPPORTED],
      [500, 'Could not send image. Try again.'],
    ])('is not added when the server answers %i', async (status, message) => {
      page.messageApi.uploadMessage.mockReturnValueOnce(throwError(() => ({ status })));
      await page.attach(GIF());
      expect(page.toast.error).toHaveBeenCalledExactlyOnceWith(message);
      expect(page.messages).toEqual(['mine', 'theirs']);
      expect(page.preview('Ada Lovelace')).toBe('Hello');
    });

    it('is not sent when the file cannot be read', async () => {
      vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (this: FileReader) {
        setTimeout(() => this.dispatchEvent(new ProgressEvent('error')));
      });
      await page.attach(GIF());
      expect(page.toast.error).toHaveBeenCalledExactlyOnceWith('Could not send image. Try again.');
      expect(page.messageApi.uploadMessage).not.toHaveBeenCalled();
    });

    it('goes to the chat it was picked in when another one is opened before the file is read', async () => {
      page.pickFile(GIF());
      expect(page.messageApi.uploadMessage).not.toHaveBeenCalled();
      await page.openChat('Alan Turing');
      await page.settle(10);

      expect(page.messageApi.uploadMessage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ chatId: 'chat-1' }));
      expect(page.openChatName).toBe('Alan Turing');
      expect(page.messages).toEqual([]);
    });

    it('updates only the list when another chat is open by the time of the answer', async () => {
      const answer = answerTo(page.messageApi.uploadMessage);
      await page.attach(GIF());
      expect(page.preview('Ada Lovelace')).toBe('Hello');
      await page.openChat('Alan Turing');
      await answer(78);

      expect(page.messages).toEqual([]);
      expect(page.preview('Ada Lovelace')).toBe('Attachment');
      expect(page.listTime('Ada Lovelace')).toBe('12:00');
      expect(page.unread('Ada Lovelace')).toBe('');
      expect(page.preview('Alan Turing')).toBe('Hi');
      expect(page.listTime('Alan Turing')).toBe('09:00');
    });
  });
});
