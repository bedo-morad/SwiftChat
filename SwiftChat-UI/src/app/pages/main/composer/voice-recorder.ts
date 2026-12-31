import {inject, Injectable, OnDestroy, signal} from '@angular/core';
import {ToastService} from '../../../utils/toast/toast-service';

const LIMIT_MS = 30 * 60 * 1000;
/** How often the timer runs, and how much audio the browser hands over at a time. */
const TICK_MS = 250;
const BITS_PER_SECOND = 64000;
const MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'video/webm',
] as const;
const UNSUPPORTED_MESSAGE = 'Voice messages are not supported in this browser';

/** `stopped` is at the limit or without a microphone. The recording waits to be sent or cancelled. */
export type RecordingState = 'idle' | 'recording' | 'paused' | 'stopped';

interface Recording {
  readonly microphone: MediaStream;
  readonly recorder: MediaRecorder;
  /** All of it, once the recorder has stopped. The microphone is off by then. */
  readonly audio: Promise<Blob>;
  stop(): void;
}

/**
 * Records one voice message at a time, for up to 30 minutes, and tells the user when it
 * can't. It does not know what the recording is for.
 * Provide it from the component that uses it, so that the microphone goes off with it.
 */
@Injectable()
export class VoiceRecorder implements OnDestroy {
  private readonly toast = inject(ToastService);

  private readonly currentState = signal<RecordingState>('idle');
  readonly state = this.currentState.asReadonly();
  private readonly elapsed = signal(0);
  /** The length of the recording, without its pauses. */
  readonly elapsedMs = this.elapsed.asReadonly();

  private recording: Recording | undefined;
  /** When the recording would have started if it had no pauses. */
  private startedAt = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  /** Changes with every start and cancel, to notice those while the user is asked for permission. */
  private attempt = 0;

  /** The result is false when no recording was started. */
  async start(): Promise<boolean> {
    if (this.recording) {
      return false;
    }
    const mimeType = typeof MediaRecorder === 'undefined'
      ? null
      : selectRecorderMimeType(type => MediaRecorder.isTypeSupported(type));
    if (!mimeType || !navigator.mediaDevices?.getUserMedia) {
      this.toast.error(UNSUPPORTED_MESSAGE);
      return false;
    }
    const attempt = ++this.attempt;
    let microphone: MediaStream;
    try {
      microphone = await navigator.mediaDevices.getUserMedia({audio: {channelCount: 1}});
    } catch {
      this.toast.error('Microphone access is required to record voice messages');
      return false;
    }
    if (attempt !== this.attempt) {
      turnOff(microphone);
      return false;
    }
    try {
      this.recording = record(microphone, mimeType);
    } catch {
      turnOff(microphone);
      this.toast.error(UNSUPPORTED_MESSAGE);
      return false;
    }
    this.startedAt = Date.now();
    this.currentState.set('recording');
    this.timer = setInterval(() => this.updateTimer(), TICK_MS);
    void this.watchMicrophone(this.recording);
    return true;
  }

  togglePause(): void {
    const recorder = this.recording?.recorder;
    if (recorder?.state === 'recording') {
      recorder.pause();
      this.elapsed.set(Date.now() - this.startedAt);
      this.currentState.set('paused');
    } else if (recorder?.state === 'paused') {
      recorder.resume();
      this.startedAt = Date.now() - this.elapsed();
      this.currentState.set('recording');
    }
  }

  /**
   * Stops, and returns what was recorded, or null when nothing was. The recorder is free at
   * once, so neither `cancel` nor a new recording gets in the way of this one any more.
   */
  async finish(): Promise<Blob | null> {
    const recording = this.recording;
    this.reset();
    if (!recording) {
      return null;
    }
    recording.stop();
    return recording.audio;
  }

  /** Stops and drops what was recorded, also when the user is still being asked for permission. */
  cancel(): void {
    this.attempt++;
    if (this.recording) {
      this.recording.stop();
      // The recorder does so as well, but a moment later.
      turnOff(this.recording.microphone);
    }
    this.reset();
  }

  ngOnDestroy(): void {
    this.cancel();
  }

  private updateTimer(): void {
    if (this.currentState() !== 'recording') {
      return;
    }
    this.elapsed.set(Date.now() - this.startedAt);
    if (this.elapsed() >= LIMIT_MS) {
      this.recording!.stop();
      this.waitForUser('Maximum length reached — recording stopped');
    }
  }

  /** The browser stops the recorder by itself when the microphone is gone, for example unplugged. */
  private async watchMicrophone(recording: Recording): Promise<void> {
    await recording.audio;
    if (this.recording === recording && this.currentState() !== 'stopped') {
      this.waitForUser('Microphone disconnected — recording stopped');
    }
  }

  private waitForUser(reason: string): void {
    clearInterval(this.timer);
    this.currentState.set('stopped');
    this.toast.error(reason);
  }

  private reset(): void {
    clearInterval(this.timer);
    this.recording = undefined;
    this.currentState.set('idle');
    this.elapsed.set(0);
  }
}

/** The first type that the browser can record, or null. */
export function selectRecorderMimeType(isSupported: (mimeType: string) => boolean): string | null {
  return MIME_TYPES.find(isSupported) ?? null;
}

function record(microphone: MediaStream, mimeType: string): Recording {
  const recorder = new MediaRecorder(microphone, {mimeType, audioBitsPerSecond: BITS_PER_SECOND});
  const chunks: Blob[] = [];
  let finish!: () => void;
  const audio = new Promise<Blob>(resolve => {
    finish = () => {
      turnOff(microphone);
      resolve(new Blob(chunks, {type: mimeType}));
    };
  });
  recorder.ondataavailable = ({data}) => chunks.push(data);
  recorder.onstop = finish;
  recorder.start(TICK_MS);

  const stop = () => {
    if (recorder.state === 'inactive') {
      return;
    }
    try {
      recorder.stop();
    } catch {
      finish(); // With what there is, because the browser will not report the end.
    }
  };
  return {microphone, recorder, audio, stop};
}

function turnOff(microphone: MediaStream): void {
  microphone.getTracks().forEach(track => track.stop());
}
