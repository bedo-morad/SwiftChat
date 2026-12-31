import { TestBed } from '@angular/core/testing';

import { ToastService } from '../../../utils/toast/toast-service';
import { FakeMicrophone, FakeRecorder, stubVoiceApis } from '../voice.testing';
import { selectRecorderMimeType, VoiceRecorder } from './voice-recorder';

/** Races and the microphone. What a user sees is covered by the recording spec of the main page. */
describe('VoiceRecorder', () => {
  let recorder: VoiceRecorder;
  let microphone: FakeMicrophone;
  const toast = vi.fn<ToastService['error']>();

  beforeEach(() => {
    vi.useFakeTimers();
    microphone = new FakeMicrophone();
    stubVoiceApis(microphone);
    toast.mockReset();
    TestBed.configureTestingModule({
      providers: [VoiceRecorder, { provide: ToastService, useValue: { error: toast } }],
    });
    recorder = TestBed.inject(VoiceRecorder);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** Destroys the recorder, as leaving the chat on a phone or closing the page does. */
  const destroy = () => TestBed.resetTestingModule();
  /** Lets the browser hand over the last audio. */
  async function textOf(audio: Promise<Blob | null>): Promise<string | undefined> {
    await vi.advanceTimersByTimeAsync(0);
    return (await audio)?.text();
  }

  it.each([
    ['is cancelled', () => recorder.cancel()],
    ['is destroyed', destroy],
    ['records again', () => recorder.start()],
  ])('still returns a finished recording when it %s before the browser has stopped', async (_, action) => {
    await recorder.start();
    const audio = recorder.finish();
    expect(recorder.state()).toBe('idle');
    await action();
    expect(await textOf(audio)).toBe('1end');
  });

  it('returns a recording once', async () => {
    await recorder.start();
    const audio = [recorder.finish(), recorder.finish()];
    expect(await Promise.all(audio.map(textOf))).toEqual(['1end', undefined]);
    expect(await recorder.finish()).toBeNull();
  });

  it('has the microphone off as soon as it is cancelled, and in the end after it finished', async () => {
    await recorder.start();
    recorder.cancel();
    expect(microphone.isOn).toBe(false);
    await recorder.start();
    await textOf(recorder.finish());
    expect(microphone.isOn).toBe(false);
  });

  describe('when the browser fails to stop', () => {
    beforeEach(() => {
      vi.spyOn(FakeRecorder.prototype, 'stop').mockImplementation(() => { throw new Error('fail'); });
      return recorder.start();
    });

    it('returns what it has when it is finished, with the microphone off', async () => {
      const audio = recorder.finish();
      expect(recorder.state()).toBe('idle');
      expect(microphone.isOn).toBe(false);
      expect(await textOf(audio)).toBe('1');
    });

    it('is free again after a cancel, with the microphone off', () => {
      recorder.cancel();
      expect(recorder.state()).toBe('idle');
      expect(microphone.isOn).toBe(false);
    });

    it('can still be finished at the limit, with the microphone off', async () => {
      vi.advanceTimersByTime(30 * 60 * 1000);
      expect(recorder.state()).toBe('stopped');
      expect(microphone.isOn).toBe(false);
      expect(await textOf(recorder.finish())).toMatch(/^1\.+$/);
    });
  });

  it.each([
    ['finished', () => recorder.finish()],
    ['cancelled', () => recorder.cancel()],
  ])('leaves no timer running once it is %s', async (_, end) => {
    await recorder.start();
    void end();
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('returns the whole recording when it is finished right at the limit', async () => {
    await recorder.start();
    vi.advanceTimersByTime(30 * 60 * 1000 - 1);
    expect(recorder.state()).toBe('recording');
    let audio!: Promise<Blob | null>;
    // Told when the recorder was asked to stop, but the browser has not done so yet.
    toast.mockImplementationOnce(() => { audio = recorder.finish(); });
    vi.advanceTimersByTime(250);
    expect(await textOf(audio)).toMatch(/^1\.+end$/);
    expect(recorder.state()).toBe('idle');
  });

  it.each([
    ['cancelled', () => recorder.cancel()],
    ['destroyed', destroy],
  ])('turns the microphone off again when the permission comes after it was %s', async (_, action) => {
    const allow = microphone.askFirst();
    const started = recorder.start();
    action();
    allow();
    expect(await started).toBe(false);
    expect(microphone.getUserMedia).toHaveBeenCalledOnce();
    expect(microphone.isOn).toBe(false);
    expect(recorder.state()).toBe('idle');
  });

  it.each([
    ['at the same time', async () => { await Promise.all([recorder.start(), recorder.start()]); }],
    ['one after the other', async () => { await recorder.start(); await recorder.start(); }],
  ])('uses only one microphone when it is started twice, %s', async (_, startTwice) => {
    await startTwice();
    expect(recorder.state()).toBe('recording');
    recorder.cancel();
    expect(microphone.isOn).toBe(false);
  });
});

describe('selectRecorderMimeType', () => {
  it('returns the first supported candidate in probe order', () => {
    const probed: string[] = [];
    const result = selectRecorderMimeType(m => {
      probed.push(m);
      return true;
    });
    expect(result).toBe('audio/webm;codecs=opus');
    expect(probed).toEqual(['audio/webm;codecs=opus']);
  });

  it('falls back to audio/webm when opus is unsupported', () => {
    expect(selectRecorderMimeType(m => m === 'audio/webm')).toBe('audio/webm');
  });

  it('falls back to video/webm when only that is supported', () => {
    const probed: string[] = [];
    const result = selectRecorderMimeType(m => {
      probed.push(m);
      return m === 'video/webm';
    });
    expect(result).toBe('video/webm');
    expect(probed).toEqual(['audio/webm;codecs=opus', 'audio/webm', 'video/webm']);
  });

  it('returns null when no candidate is supported', () => {
    expect(selectRecorderMimeType(() => false)).toBeNull();
  });
});
