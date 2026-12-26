import { vi } from 'vitest';

/** A microphone that needs no device. It allows recording unless told otherwise. */
export class FakeMicrophone {
  private readonly tracks: { live: boolean }[] = [];
  private answer: () => Promise<void> = () => Promise.resolve();
  readonly getUserMedia = vi.fn(async (_constraints: MediaStreamConstraints) => {
    await this.answer();
    const track = { live: true };
    this.tracks.push(track);
    const stop = () => { track.live = false; };
    return { getTracks: () => [{ stop }], getAudioTracks: () => [{ stop }] };
  });

  /** Whether the browser would show that the microphone is in use. */
  get isOn(): boolean {
    return this.tracks.some(track => track.live);
  }

  deny(): void {
    this.answer = () => Promise.reject(new DOMException('Denied', 'NotAllowedError'));
  }

  /** Leaves the permission question open. Call the result to allow the microphone. */
  askFirst(): () => void {
    let allow!: () => void;
    const allowed = new Promise<void>(resolve => { allow = resolve; });
    this.answer = () => allowed;
    return allow;
  }
}

/**
 * Stands in for MediaRecorder. Its audio is text: the number of the recording, followed
 * by a dot for every slice of time that was recorded, and "end".
 */
export class FakeRecorder extends EventTarget {
  static supported = true;
  static count = 0;
  static isTypeSupported(type: string): boolean {
    return FakeRecorder.supported && type.startsWith('audio/webm');
  }

  state: RecordingState = 'inactive';
  ondataavailable?: (event: Event) => void;
  onstop?: (event: Event) => void;
  private slices?: ReturnType<typeof setInterval>;

  constructor(_stream: unknown, readonly options?: MediaRecorderOptions) {
    super();
  }

  start(slice: number): void {
    this.state = 'recording';
    this.send(`${++FakeRecorder.count}`);
    this.slices = setInterval(() => this.state === 'recording' && this.send('.'), slice);
  }

  pause(): void {
    this.requireActive();
    this.state = 'paused';
  }

  resume(): void {
    this.requireActive();
    this.state = 'recording';
  }

  /** Hands over the last audio later, as the browser does. */
  stop(): void {
    this.requireActive();
    this.state = 'inactive';
    clearInterval(this.slices);
    setTimeout(() => {
      this.send('end');
      this.emit(new Event('stop'));
    });
  }

  private requireActive(): void {
    if (this.state === 'inactive') {
      throw new DOMException('Not recording', 'InvalidStateError');
    }
  }

  private send(audio: string): void {
    const data = new Blob([audio], { type: this.options?.mimeType });
    this.emit(Object.assign(new Event('dataavailable'), { data }));
  }

  private emit(event: Event): void {
    this.dispatchEvent(event);
    (event.type === 'stop' ? this.onstop : this.ondataavailable)?.(event);
  }
}

/** Stands in for `Audio`, which jsdom cannot play. Everything is loaded at once and 3 seconds long. */
export class FakeAudio extends EventTarget {
  /** The sources that were played, oldest first. */
  static readonly played: string[] = [];

  src = '';
  readonly readyState = 4;
  readonly duration = 3;
  currentTime = 0;
  playbackRate = 1;

  canPlayType(): string {
    return 'probably';
  }

  async play(): Promise<void> {
    FakeAudio.played.push(this.src);
  }

  pause(): void {}

  load(): void {}

  removeAttribute(): void {
    this.src = '';
  }
}

/** Puts the stand-ins in place. Local copies of audio get the addresses "blob:1", "blob:2", ... */
export function stubVoiceApis(microphone: FakeMicrophone): void {
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  vi.stubGlobal('Audio', FakeAudio);
  Object.defineProperty(navigator, 'mediaDevices', { value: microphone, configurable: true });
  let urls = 0;
  URL.createObjectURL = vi.fn(() => `blob:${++urls}`);
  URL.revokeObjectURL = vi.fn();
  FakeRecorder.supported = true;
  FakeRecorder.count = 0;
  FakeAudio.played.length = 0;
}
