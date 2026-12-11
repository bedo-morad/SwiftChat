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
import { MessageResponse } from '../../../services/models/message-response';
import { MessageService } from '../../../services/services/message.service';
import { formatRecordingTimer } from '../../../services/voice-recorder';

const WAVEFORM_BAR_COUNT = 30;
const PLAYBACK_SPEEDS = [1, 1.5, 2] as const;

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
    const audio = this.ensureAudio();
    const ready = await this.ensureSource();
    if (!ready) {
      return;
    }
    try {
      const result = audio.play() as unknown;
      if (result instanceof Promise) {
        await result;
      }
      this.isPlaying.set(true);
    } catch {
      this.isPlaying.set(false);
      this.hasError.set(true);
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
    const rect = target.getBoundingClientRect();
    if (!rect || rect.width <= 0) {
      return;
    }
    const ratio = Math.min(1, Math.max(0, event.offsetX / rect.width));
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

  private ensureAudio(): HTMLAudioElement {
    if (this.audio) {
      return this.audio;
    }
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.playbackRate = PLAYBACK_SPEEDS[this.speedIndex()];
    audio.addEventListener('loadedmetadata', () => {
      const d = audio.duration;
      if (Number.isFinite(d)) {
        this.duration.set(d);
      } else if (!this.durationSeekAttempted) {
        this.durationSeekAttempted = true;
        this.durationCoercePending = true;
        try {
          audio.currentTime = Number.MAX_SAFE_INTEGER;
        } catch {
          // Duration coercion is best-effort.
        }
      }
    });
    audio.addEventListener('durationchange', () => {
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
      this.currentTime.set(audio.currentTime || 0);
    });
    audio.addEventListener('ended', () => {
      this.isPlaying.set(false);
      this.currentTime.set(0);
    });
    audio.addEventListener('play', () => {
      this.isPlaying.set(true);
    });
    audio.addEventListener('pause', () => {
      this.isPlaying.set(false);
    });
    audio.addEventListener('error', () => {
      if (!this.sourceLoaded) {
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

  private async ensureSource(): Promise<boolean> {
    const audio = this.ensureAudio();
    if (this.sourceLoaded && audio.src) {
      return true;
    }
    const local = this.localUrl();
    if (local) {
      try {
        audio.src = local;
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
