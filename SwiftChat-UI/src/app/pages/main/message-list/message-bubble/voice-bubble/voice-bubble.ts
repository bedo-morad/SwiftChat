import {
  Component,
  OnChanges,
  OnDestroy,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { MessageResponse } from '../../../../../services/models/message-response';
import { MessageService } from '../../../../../services/services/message.service';
import { formatRecordingTimer } from '../../../../../utils/format-recording-timer';

const WAVEFORM_BAR_COUNT = 30;
const PLAYBACK_SPEEDS = [1, 1.5, 2] as const;
const METADATA_TIMEOUT_MS = 5000;
const DURATION_COERCION_TIMEOUT_MS = 3000;

/**
 * Seek ratio for a click on the waveform container.
 *
 * Computed from client coordinates against the container rect so it is
 * correct regardless of which child bar was hit. (MouseEvent.offsetX is
 * relative to the event target's padding edge — a child bar span — not
 * the container, so it must not be used here.)
 */
export function waveformSeekRatio(clientX: number, rectLeft: number, rectWidth: number): number {
  if (
    !Number.isFinite(clientX) ||
    !Number.isFinite(rectLeft) ||
    !Number.isFinite(rectWidth) ||
    rectWidth <= 0
  ) {
    return 0;
  }
  return Math.min(1, Math.max(0, (clientX - rectLeft) / rectWidth));
}

@Component({
  selector: 'app-voice-bubble',
  templateUrl: './voice-bubble.html',
  styleUrl: './voice-bubble.scss',
})
export class VoiceBubble implements OnChanges, OnDestroy {
  readonly message = input.required<MessageResponse>();
  readonly localUrl = input<string | null>(null);
  readonly sent = input<boolean>(false);

  readonly isPlaying = signal(false);
  readonly isLoading = signal(false);
  readonly hasError = signal(false);
  readonly currentTime = signal(0);
  readonly duration = signal<number | null>(null);
  readonly speedIndex = signal(0);

  private readonly messageService = inject(MessageService);

  private audio: HTMLAudioElement | null = null;
  private ownObjectUrl: string | null = null;
  private sourceLoaded = false;
  private sourceGeneration = 0;
  private cacheKey: string | undefined;
  private durationSeekAttempted = false;
  private durationCoercePending = false;
  private webmPlayable: boolean | null = null;

  readonly barHeights = computed<number[]>(() => {
    const seed = this.waveformSeed();
    let state = (seed >>> 0) || 1;
    const heights: number[] = [];
    for (let i = 0; i < WAVEFORM_BAR_COUNT; i++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      heights.push(6 + Math.round((state / 4294967296) * 16));
    }
    return heights;
  });

  readonly playedCount = computed<number>(() => {
    const d = this.duration();
    if (d === null || !Number.isFinite(d) || d <= 0) {
      return 0;
    }
    return Math.min(WAVEFORM_BAR_COUNT, Math.round((this.currentTime() / d) * WAVEFORM_BAR_COUNT));
  });

  readonly isSeekable = computed<boolean>(() => {
    const d = this.duration();
    return d !== null && Number.isFinite(d) && d > 0;
  });

  readonly speedLabel = computed<string>(() => `${PLAYBACK_SPEEDS[this.speedIndex()]}x`);

  readonly timeLabel = computed<string>(() => {
    const d = this.duration();
    if (d === null || !Number.isFinite(d)) {
      return '--:--';
    }
    return `${formatRecordingTimer(this.currentTime() * 1000)} / ${formatRecordingTimer(d * 1000)}`;
  });

  ngOnChanges(): void {
    const key = this.localUrl() ?? `id:${this.message().id}`;
    if (key !== this.cacheKey) {
      this.cacheKey = key;
      this.resetPlaybackState();
    }
  }

  ngOnDestroy(): void {
    this.sourceGeneration++;
    try {
      this.audio?.pause();
    } catch {
      // Nothing to clean up in the audio element.
    }
    if (this.ownObjectUrl) {
      URL.revokeObjectURL(this.ownObjectUrl);
      this.ownObjectUrl = null;
    }
  }

  async togglePlay(): Promise<void> {
    if (this.isPlaying()) {
      try {
        this.audio?.pause();
      } catch {
        // Pause failures should not surface as playback errors.
      }
      this.isPlaying.set(false);
      return;
    }
    if (this.isLoading()) {
      return;
    }
    if (this.hasError()) {
      this.hasError.set(false);
      this.invalidateAudioElement();
    }
    const audio = this.ensureAudio();
    const generation = this.sourceGeneration;
    const ready = await this.ensureSource();
    if (!ready || generation !== this.sourceGeneration) {
      return;
    }
    const prepared = await this.preparePlayback(audio, generation);
    if (!prepared || generation !== this.sourceGeneration) {
      return;
    }
    try {
      audio.playbackRate = PLAYBACK_SPEEDS[this.speedIndex()];
    } catch {
      // Playback rate is best-effort.
    }
    try {
      const result = audio.play() as unknown;
      if (result instanceof Promise) {
        await result;
      }
      if (generation !== this.sourceGeneration) {
        return;
      }
      this.isPlaying.set(true);
    } catch (error) {
      if (generation !== this.sourceGeneration) {
        return;
      }
      this.isPlaying.set(false);
      const isAbortError =
        error instanceof DOMException
          ? error.name === 'AbortError'
          : (error as { name?: unknown } | null)?.name === 'AbortError';
      if (!isAbortError) {
        this.hasError.set(true);
      }
    }
  }

  cycleSpeed(): void {
    const next = (this.speedIndex() + 1) % PLAYBACK_SPEEDS.length;
    this.speedIndex.set(next);
    try {
      if (this.audio) {
        this.audio.playbackRate = PLAYBACK_SPEEDS[next];
      }
    } catch {
      // Playback rate is best-effort.
    }
  }

  onWaveformClick(event: MouseEvent): void {
    if (!this.isSeekable()) {
      return;
    }
    const target = event.currentTarget as HTMLElement;
    if (!target) {
      return;
    }
    const rect = target.getBoundingClientRect();
    if (!rect || rect.width <= 0) {
      return;
    }
    const ratio = waveformSeekRatio(event.clientX, rect.left, rect.width);
    const d = this.duration();
    if (d === null) {
      return;
    }
    this.seekTo(ratio * d);
  }

  onWaveformKeydown(event: KeyboardEvent): void {
    if (!this.isSeekable()) {
      return;
    }
    const d = this.duration();
    if (d === null) {
      return;
    }
    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault();
        this.seekTo(this.currentTime() - 5);
        break;
      case 'ArrowRight':
        event.preventDefault();
        this.seekTo(this.currentTime() + 5);
        break;
      case 'Home':
        event.preventDefault();
        this.seekTo(0);
        break;
      case 'End':
        event.preventDefault();
        this.seekTo(d);
        break;
      default:
        break;
    }
  }

  ariaValueMax(): number {
    const d = this.duration();
    return d !== null && Number.isFinite(d) ? Math.round(d) : 0;
  }

  ariaValueNow(): number {
    return Math.round(this.currentTime());
  }

  ariaValueText(): string {
    const d = this.duration();
    if (d === null || !Number.isFinite(d)) {
      return '--:--';
    }
    return `${formatRecordingTimer(this.currentTime() * 1000)} of ${formatRecordingTimer(d * 1000)}`;
  }

  private waveformSeed(): number {
    const msg = this.message();
    if (msg.id != null) {
      return msg.id;
    }
    const text = `${msg.senderId ?? ''}${msg.createdAt ?? ''}`;
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  private isWebmPlayable(): boolean {
    if (this.webmPlayable !== null) {
      return this.webmPlayable;
    }
    try {
      const probe = new Audio();
      this.webmPlayable = probe.canPlayType('audio/webm') !== '';
    } catch {
      this.webmPlayable = false;
    }
    return this.webmPlayable;
  }

  private computeUnsupported(): boolean {
    if (this.localUrl()) {
      return false;
    }
    return !this.isWebmPlayable();
  }

  private resetPlaybackState(): void {
    this.sourceGeneration++;
    this.isPlaying.set(false);
    this.isLoading.set(false);
    this.currentTime.set(0);
    this.duration.set(null);
    this.speedIndex.set(0);
    this.durationSeekAttempted = false;
    this.durationCoercePending = false;
    this.sourceLoaded = false;
    if (this.audio) {
      try {
        this.audio.pause();
      } catch {
        // Ignore pause failures while resetting.
      }
      try {
        this.audio.playbackRate = 1;
      } catch {
        // Ignore playback-rate failures while resetting.
      }
      try {
        this.audio.removeAttribute('src');
        this.audio.load();
      } catch {
        // Ignore load failures while resetting.
      }
    }
    if (this.ownObjectUrl) {
      URL.revokeObjectURL(this.ownObjectUrl);
      this.ownObjectUrl = null;
    }
    this.hasError.set(this.computeUnsupported());
  }

  // Discard the cached element without revoking ownObjectUrl or resetting
  // durationSeekAttempted, so the next play reattaches the cached URL to a
  // fresh element instead of seeking the old one (which fails on some WebM
  // files in Chromium). resetPlaybackState() keeps its distinct revoke path.
  private invalidateAudioElement(): void {
    this.sourceGeneration++;
    this.sourceLoaded = false;
    if (this.audio) {
      try {
        this.audio.pause();
      } catch {
        // Ignore pause failures while discarding the element.
      }
    }
    this.audio = null;
  }

  private ensureAudio(): HTMLAudioElement {
    if (this.audio) {
      return this.audio;
    }
    const audio = new Audio();
    // 'metadata' preload makes Chromium seek on play(), which fails on some
    // MediaRecorder WebM files; 'auto' streams sequentially instead.
    audio.preload = 'auto';
    audio.playbackRate = PLAYBACK_SPEEDS[this.speedIndex()];
    audio.addEventListener('loadedmetadata', () => {
      if (this.audio !== audio) {
        return;
      }
      const d = audio.duration;
      if (Number.isFinite(d)) {
        this.duration.set(d);
      }
      // Non-finite durations are coerced in preparePlayback(), awaited
      // before play(), so a failed coercion seek cannot interrupt play()
      // or leave the element in a terminal pipeline-error state.
    });
    audio.addEventListener('durationchange', () => {
      if (this.audio !== audio) {
        return;
      }
      const d = audio.duration;
      if (Number.isFinite(d)) {
        this.duration.set(d);
        if (this.durationCoercePending) {
          this.durationCoercePending = false;
          try {
            audio.currentTime = 0;
          } catch {
            // Resetting after coercion is best-effort.
          }
          this.currentTime.set(0);
        }
      }
    });
    audio.addEventListener('timeupdate', () => {
      if (this.audio !== audio) {
        return;
      }
      this.currentTime.set(audio.currentTime || 0);
    });
    audio.addEventListener('ended', () => {
      if (this.audio !== audio) {
        return;
      }
      this.isPlaying.set(false);
      this.currentTime.set(0);
      this.invalidateAudioElement();
    });
    audio.addEventListener('play', () => {
      if (this.audio !== audio) {
        return;
      }
      this.isPlaying.set(true);
    });
    audio.addEventListener('pause', () => {
      if (this.audio !== audio) {
        return;
      }
      this.isPlaying.set(false);
    });
    audio.addEventListener('error', () => {
      if (this.audio !== audio || !this.sourceLoaded || this.durationCoercePending) {
        return;
      }
      this.isPlaying.set(false);
      this.hasError.set(true);
    });
    this.audio = audio;
    return audio;
  }

  private seekTo(seconds: number): void {
    const d = this.duration();
    if (d === null || !Number.isFinite(d) || !this.audio) {
      return;
    }
    const clamped = Math.min(d, Math.max(0, seconds));
    try {
      this.audio.currentTime = clamped;
    } catch {
      // Seek failures leave the displayed position unchanged.
      return;
    }
    this.currentTime.set(clamped);
  }

  private async preparePlayback(
    audio: HTMLAudioElement,
    generation: number,
  ): Promise<boolean> {
    if (audio.readyState < 1) {
      this.isLoading.set(true);
      await this.waitForLoadedMetadata(audio, METADATA_TIMEOUT_MS);
      if (generation !== this.sourceGeneration) {
        return false;
      }
      this.isLoading.set(false);
      // On error/timeout, fall through and let play() surface genuine
      // failures; a still-NaN duration simply skips coercion below.
    }
    if (generation !== this.sourceGeneration) {
      return false;
    }
    const d = audio.duration;
    if (Number.isFinite(d)) {
      this.duration.set(d);
      return true;
    }
    // Only an infinite duration (common for MediaRecorder WebM) can be
    // coerced by seeking to the end. NaN means metadata has not loaded.
    if (d !== Infinity || this.durationSeekAttempted) {
      return true;
    }
    this.durationSeekAttempted = true;
    this.durationCoercePending = true;
    this.isLoading.set(true);
    let coerced = false;
    try {
      audio.currentTime = Number.MAX_SAFE_INTEGER;
      coerced = await this.waitForCoercedDuration(audio, DURATION_COERCION_TIMEOUT_MS);
    } catch {
      coerced = false;
    }
    if (generation !== this.sourceGeneration) {
      return false;
    }
    if (coerced && Number.isFinite(audio.duration)) {
      this.duration.set(audio.duration);
      this.durationCoercePending = false;
      try {
        audio.currentTime = 0;
      } catch {
        // Resetting after coercion is best-effort.
      }
      this.currentTime.set(0);
      this.isLoading.set(false);
      return true;
    }
    // Coercion seek failed or timed out (Chromium's demuxer can error on
    // the seek). That alone must not mark the message unplayable: reset
    // the element pipeline with load() on the same src and play from the
    // start instead. Keep durationCoercePending set during the reload so
    // a late error from the failed seek stays suppressed.
    try {
      audio.pause();
    } catch {
      // Ignore pause failures while recovering.
    }
    // Register the metadata wait before load(): readyState still holds its
    // stale pre-reset value in this synchronous turn, so the shortcut in
    // waitForLoadedMetadata() would resolve before the reload finishes and
    // play() would race Chromium's pipeline reset into another demuxer error.
    const metadataWait = this.waitForLoadedMetadata(audio, METADATA_TIMEOUT_MS, true);
    try {
      audio.load();
    } catch {
      // Ignore load failures while recovering; play() will surface them.
    }
    try {
      audio.playbackRate = PLAYBACK_SPEEDS[this.speedIndex()];
    } catch {
      // Playback rate is best-effort.
    }
    await metadataWait;
    if (generation !== this.sourceGeneration) {
      return false;
    }
    this.durationCoercePending = false;
    this.isLoading.set(false);
    if (Number.isFinite(audio.duration)) {
      this.duration.set(audio.duration);
    }
    return true;
  }

  private waitForLoadedMetadata(
    audio: HTMLAudioElement,
    timeoutMs: number,
    forceEventWait = false,
  ): Promise<boolean> {
    if (!forceEventWait && audio.readyState >= 1) {
      return Promise.resolve(true);
    }
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (value: boolean): void => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        audio.removeEventListener('loadedmetadata', onLoaded);
        audio.removeEventListener('error', onError);
        resolve(value);
      };
      const onLoaded = (): void => finish(true);
      const onError = (): void => finish(false);
      const timer = setTimeout(() => finish(false), timeoutMs);
      audio.addEventListener('loadedmetadata', onLoaded);
      audio.addEventListener('error', onError);
    });
  }

  private waitForCoercedDuration(
    audio: HTMLAudioElement,
    timeoutMs: number,
  ): Promise<boolean> {
    if (Number.isFinite(audio.duration)) {
      return Promise.resolve(true);
    }
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (value: boolean): void => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        audio.removeEventListener('durationchange', onDurationChange);
        audio.removeEventListener('error', onError);
        resolve(value);
      };
      const onDurationChange = (): void => {
        if (Number.isFinite(audio.duration)) {
          finish(true);
        }
      };
      const onError = (): void => finish(false);
      const timer = setTimeout(() => finish(false), timeoutMs);
      audio.addEventListener('durationchange', onDurationChange);
      audio.addEventListener('error', onError);
    });
  }

  private async ensureSource(): Promise<boolean> {
    const audio = this.ensureAudio();
    if (this.sourceLoaded && audio.src) {
      return true;
    }
    const local = this.localUrl();
    const reusableUrl = local || this.ownObjectUrl;
    if (reusableUrl) {
      try {
        audio.src = reusableUrl;
      } catch {
        this.hasError.set(true);
        return false;
      }
      this.sourceLoaded = true;
      return true;
    }
    if (!this.isWebmPlayable()) {
      this.hasError.set(true);
      return false;
    }
    const id = this.message().id;
    if (id == null) {
      this.hasError.set(true);
      return false;
    }
    const generation = this.sourceGeneration;
    this.isLoading.set(true);
    try {
      const blob = await firstValueFrom(this.messageService.getMessageMedia({ messageId: id }));
      if (generation !== this.sourceGeneration) {
        return false;
      }
      const url = URL.createObjectURL(blob);
      this.ownObjectUrl = url;
      audio.src = url;
      this.sourceLoaded = true;
      this.isLoading.set(false);
      return true;
    } catch {
      if (generation === this.sourceGeneration) {
        this.isLoading.set(false);
        this.hasError.set(true);
      }
      return false;
    }
  }
}
