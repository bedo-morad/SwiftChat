import { of, Subject, throwError } from 'rxjs';

import { MessageResponse } from '../../services/models/message-response';
import { closePage, MainPage, openPage } from './main.testing';
import { mine } from './test-data.testing';
import { FakeAudio, FakeRecorder } from './voice.testing';

vi.mock('sockjs-client', () => ({ default: vi.fn() }));

const HALF_HOUR = 30 * 60 * 1000;

describe('Main page: voice recording', () => {
  let page: MainPage;

  beforeEach(async () => {
    page = await openPage();
    await page.openChat('Ada Lovelace');
  });

  afterEach(() => closePage(page));

  const record = () => page.click('Record a voice message');
  const isRecording = () => page.find('.recording-bar') !== null;
  const timer = () => page.text('.rec-timer');

  /** What was uploaded: the chat, the type and the recorded audio (see FakeRecorder). */
  async function uploads(): Promise<{ chatId: string; messageType?: string; audio: string }[]> {
    return Promise.all(page.messageApi.uploadMessage.mock.calls.map(async ([{ chatId, messageType, body }]) =>
      ({ chatId, messageType, audio: await body!.file.text() })));
  }

  it('replaces the message box with a running timer', async () => {
    await record();
    expect(page.microphone.isOn).toBe(true);
    expect(isRecording()).toBe(true);
    expect(page.find('[aria-label="Message"]')).toBeNull();
    expect(timer()).toBe('0:00');
    await page.settle(1000);
    expect(timer()).toBe('0:01');
    await page.settle(64_000);
    expect(timer()).toBe('1:05');
  });

  it('closes the emoji picker', async () => {
    await page.click('Choose an emoji');
    await record();
    await page.click('Cancel recording');
    expect(page.find('emoji-mart')).toBeNull();
  });

  it('leaves the paused time out of the timer and of the audio', async () => {
    await record();
    await page.settle(1000);
    await page.click('Pause recording');
    await page.settle(5000);
    expect(timer()).toBe('0:01');
    await page.click('Resume recording');
    await page.settle(1000);
    expect(timer()).toBe('0:02');
    await page.click('Pause recording');
    await page.click('Send voice message');
    expect(await uploads()).toEqual([{ chatId: 'chat-1', messageType: 'AUDIO', audio: '1........end' }]);
  });

  it('sends the recording to the chat and turns the microphone off', async () => {
    await record();
    await page.settle(1000);
    await page.click('Send voice message');

    expect(await uploads()).toEqual([{ chatId: 'chat-1', messageType: 'AUDIO', audio: '1....end' }]);
    const file = page.messageApi.uploadMessage.mock.lastCall![0].body!.file as File;
    expect(file.name).toBe('voice-message.webm');
    expect(file.type).toContain('audio/webm');
    expect(page.microphone.isOn).toBe(false);
    expect(isRecording()).toBe(false);
    expect(page.messageBox.value).toBe('');
    expect(page.toast.error).not.toHaveBeenCalled();
  });

  it('shows the sent voice message in the conversation and in the list', async () => {
    await record();
    await page.click('Send voice message');

    expect(page.messages).toEqual(['mine', 'theirs', '[voice]']);
    expect(page.message(78).classList).toContain('self-message');
    expect(page.message(78).querySelector('[aria-label="Sent"]')).not.toBeNull();
    expect(page.preview('Ada Lovelace')).toBe('Voice message');
    expect(page.listTime('Ada Lovelace')).toBe('12:00');
    expect(page.preview('Alan Turing')).toBe('Hi');
  });

  it('plays the sent voice message from the local copy until the chat is left', async () => {
    await record();
    await page.click('Send voice message');
    await page.click('Play voice message');

    const recorded = vi.mocked(URL.createObjectURL).mock.lastCall![0] as Blob;
    expect(await recorded.text()).toBe('1end');
    expect(FakeAudio.played).toEqual(['blob:1']);
    expect(page.messageApi.getMessageMedia).not.toHaveBeenCalled();

    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    await page.openChat('Alan Turing');
    expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:1');
  });

  it('keeps playing when the other person sees the voice message', async () => {
    await record();
    await page.click('Send voice message');
    await page.click('Play voice message');
    await page.receive({ type: 'SEEN', chatId: 'chat-1' });

    expect(page.message(78).querySelector('[aria-label="Seen"]')).not.toBeNull();
    expect(page.findButton('Pause voice message')).toBeDefined();
    await page.click('Pause voice message');
    await page.click('Play voice message');
    expect(FakeAudio.played).toEqual(['blob:1', 'blob:1']);
    expect(page.messageApi.getMessageMedia).not.toHaveBeenCalled();
  });

  it('records again after sending', async () => {
    await record();
    await page.click('Send voice message');
    await page.settle(500);
    await record();
    await page.click('Send voice message');
    expect((await uploads()).map(({ audio }) => audio)).toEqual(['1end', '2end']);
    expect(page.microphone.isOn).toBe(false);
  });

  it('is sent once when Send is pressed twice', async () => {
    await record();
    const send = page.button('Send voice message');
    send.click();
    send.click();
    await page.settle();
    expect(await uploads()).toHaveLength(1);
  });

  it('does not start again with a double click on Send', async () => {
    await record();
    await page.click('Send voice message');
    await record();
    expect(isRecording()).toBe(false);
    expect(page.microphone.getUserMedia).toHaveBeenCalledOnce();
  });

  it('sends nothing after Cancel and turns the microphone off', async () => {
    await record();
    await page.settle(1000);
    await page.click('Cancel recording');

    expect(isRecording()).toBe(false);
    expect(page.microphone.isOn).toBe(false);
    expect(page.messageApi.uploadMessage).not.toHaveBeenCalled();
    expect(page.messages).toEqual(['mine', 'theirs']);

    await record();
    expect(timer()).toBe('0:00');
  });

  describe('at the limit of 30 minutes', () => {
    beforeEach(async () => {
      await record();
      await page.settle(HALF_HOUR - 1000);
      expect(timer()).toBe('29:59');
      expect(page.microphone.isOn).toBe(true);
      await page.settle(1010);
    });

    it('stops, says so and waits for the user', async () => {
      expect(page.toast.error).toHaveBeenCalledExactlyOnceWith('Maximum length reached — recording stopped');
      expect(page.microphone.isOn).toBe(false);
      expect(page.button('Pause recording').disabled).toBe(true);
      await page.settle(5000);
      expect(timer()).toBe('30:00');
      expect(page.messageApi.uploadMessage).not.toHaveBeenCalled();

      await page.click('Send voice message');
      const [upload] = await uploads();
      expect(upload.chatId).toBe('chat-1');
      expect(upload.audio).toMatch(/^1\.+end$/);
      expect(upload.audio.length).toBeGreaterThan(7000);
      expect(isRecording()).toBe(false);
      expect(page.messages.at(-1)).toBe('[voice]');
      expect(page.messageApi.uploadMessage).toHaveBeenCalledOnce();
    });

    it('can still be cancelled', async () => {
      await page.click('Cancel recording');
      expect(isRecording()).toBe(false);
      await page.settle(5000);
      expect(page.messageApi.uploadMessage).not.toHaveBeenCalled();
    });
  });

  it('can still be sent after the microphone was unplugged, which stops the recorder', async () => {
    const start = vi.spyOn(FakeRecorder.prototype, 'start');
    await record();
    await page.settle(1000);
    (start.mock.contexts[0] as FakeRecorder).stop();
    await page.settle(5000);
    expect(page.toast.error).toHaveBeenCalledExactlyOnceWith('Microphone disconnected — recording stopped');
    expect(timer()).toBe('0:01');
    expect(page.button('Pause recording').disabled).toBe(true);
    expect(page.messageApi.uploadMessage).not.toHaveBeenCalled();

    await page.click('Send voice message');
    expect(await uploads()).toEqual([{ chatId: 'chat-1', messageType: 'AUDIO', audio: '1....end' }]);
  });

  describe('when it cannot start', () => {
    async function expectRefusal(message: string): Promise<void> {
      await record();
      expect(page.toast.error).toHaveBeenCalledExactlyOnceWith(message);
      expect(isRecording()).toBe(false);
      expect(page.microphone.isOn).toBe(false);
    }

    const UNSUPPORTED = 'Voice messages are not supported in this browser';

    it('asks for the microphone permission', async () => {
      page.microphone.deny();
      await expectRefusal('Microphone access is required to record voice messages');
    });

    it('says that the browser has no recorder', async () => {
      vi.stubGlobal('MediaRecorder', undefined);
      await expectRefusal(UNSUPPORTED);
    });

    it('says that the browser gives no access to microphones', async () => {
      Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
      await expectRefusal(UNSUPPORTED);
    });

    it('says that the browser cannot record a known format, without using the microphone', async () => {
      FakeRecorder.supported = false;
      await expectRefusal(UNSUPPORTED);
      expect(page.microphone.getUserMedia).not.toHaveBeenCalled();
    });

    it('turns the microphone off when the recorder cannot be created', async () => {
      vi.stubGlobal('MediaRecorder', class {
        static readonly isTypeSupported = FakeRecorder.isTypeSupported;
        constructor() { throw new Error('fail'); }
      });
      await expectRefusal(UNSUPPORTED);
      expect(page.microphone.getUserMedia).toHaveBeenCalledOnce();
    });

    it('turns the microphone off when the recorder fails to start', async () => {
      vi.spyOn(FakeRecorder.prototype, 'start').mockImplementation(() => { throw new Error('fail'); });
      await expectRefusal(UNSUPPORTED);
    });
  });

  describe('when another chat is opened', () => {
    it('is dropped and never sent to either chat', async () => {
      await record();
      await page.settle(1000);
      await page.openChat('Alan Turing');
      expect(isRecording()).toBe(false);
      expect(page.microphone.isOn).toBe(false);
      await page.settle(5000);
      expect(page.messageApi.uploadMessage).not.toHaveBeenCalled();

      await record();
      await page.click('Send voice message');
      expect(await uploads()).toEqual([{ chatId: 'chat-2', messageType: 'AUDIO', audio: '2end' }]);
    });

    it('does not start once the permission is given', async () => {
      const allow = page.microphone.askFirst();
      await record();
      await page.openChat('Alan Turing');
      allow();
      await page.settle();
      expect(page.microphone.getUserMedia).toHaveBeenCalledOnce();
      expect(isRecording()).toBe(false);
      expect(page.microphone.isOn).toBe(false);
    });

    it('still goes to its own chat when it was sent, but the recorder has not stopped yet', async () => {
      await record();
      page.button('Send voice message').click();
      page.chatRow('Alan Turing').click();
      await page.settle();
      expect(await uploads()).toEqual([{ chatId: 'chat-1', messageType: 'AUDIO', audio: '1end' }]);
      expect(page.microphone.isOn).toBe(false);
      expect(page.openChatName).toBe('Alan Turing');
      expect(page.messages).toEqual([]);
      expect(page.preview('Ada Lovelace')).toBe('Voice message');
    });

    it('still goes to its own chat when it was sent just before', async () => {
      await record();
      page.button('Send voice message').click();
      const answer = new Subject<MessageResponse>();
      page.messageApi.uploadMessage.mockReturnValueOnce(answer);
      await page.settle();
      await page.openChat('Alan Turing');
      answer.next({ id: 78 });
      await page.settle();

      expect((await uploads()).map(({ chatId }) => chatId)).toEqual(['chat-1']);
      expect(page.messages).toEqual([]);
      expect(page.preview('Ada Lovelace')).toBe('Voice message');
      expect(page.preview('Alan Turing')).toBe('Hi');
    });
  });

  it('turns the microphone off when the page is closed', async () => {
    await record();
    page.close();
    await vi.advanceTimersByTimeAsync(1000);
    expect(page.microphone.isOn).toBe(false);
    expect(page.messageApi.uploadMessage).not.toHaveBeenCalled();
  });

  it('releases the local copy when the page is closed', async () => {
    await record();
    await page.click('Send voice message');
    page.close();
    expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:1');
  });

  it('says so and adds nothing when the upload fails', async () => {
    page.messageApi.uploadMessage.mockReturnValueOnce(throwError(() => ({ status: 500 })));
    await record();
    await page.click('Send voice message');
    expect(page.toast.error).toHaveBeenCalledExactlyOnceWith('Could not send voice message. Try again.');
    expect(page.messages).toEqual(['mine', 'theirs']);
    expect(page.preview('Ada Lovelace')).toBe('Hello');
    expect(isRecording()).toBe(false);
  });

  it('plays the local copy when a reload showed the message before the answer', async () => {
    const answer = new Subject<MessageResponse>();
    page.messageApi.uploadMessage.mockReturnValueOnce(answer);
    await record();
    await page.click('Send voice message');
    page.messageApi.getMessagesByChatId.mockReturnValueOnce(of([mine(78, 'Voice message', { type: 'AUDIO' })]));
    await page.reconnect();
    answer.next({ id: 78 });
    await page.settle();

    await page.click('Play voice message');
    expect(FakeAudio.played).toEqual(['blob:1']);
  });

  it('keeps playing the local copy after a reload in which the message was seen', async () => {
    await record();
    await page.click('Send voice message');
    page.messageApi.getMessagesByChatId.mockReturnValueOnce(
      of([mine(78, 'Voice message', { type: 'AUDIO', state: 'SEEN' })]));
    await page.reconnect();

    expect(page.message(78).querySelector('[aria-label="Seen"]')).not.toBeNull();
    await page.click('Play voice message');
    expect(FakeAudio.played).toEqual(['blob:1']);
    expect(page.messageApi.getMessageMedia).not.toHaveBeenCalled();
  });
});
