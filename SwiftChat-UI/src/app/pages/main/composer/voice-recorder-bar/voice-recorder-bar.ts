import {Component, computed, input, output} from '@angular/core';
import {formatRecordingTimer} from '../../../../utils/format-recording-timer';
import {RecordingState} from '../voice-recorder';

/** What the composer shows instead of the message box while a voice message is recorded. */
@Component({
  selector: 'app-voice-recorder-bar',
  templateUrl: './voice-recorder-bar.html',
  styleUrl: './voice-recorder-bar.scss',
})
export class VoiceRecorderBar {
  readonly state = input.required<RecordingState>();
  readonly elapsedMs = input.required<number>();

  readonly cancelled = output();
  readonly pauseToggled = output();
  readonly sent = output();

  protected readonly timer = computed(() => formatRecordingTimer(this.elapsedMs()));
  /** The heights of the wave's bars. They only look like sound. */
  protected readonly bars = Array.from({length: 36}, (_, i) => 8 + ((i * 5 + 3) % 13));
}
