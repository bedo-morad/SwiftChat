import {Component, computed, input, output, signal} from '@angular/core';
import {imageDataUrl, imageTimeLabel} from '../../../../../utils/image-attachment';

/** Natural size in image pixels. */
export interface ImageSize {
  width: number;
  height: number;
}

/** The picture in an image message, and the button around it that opens the image viewer. */
@Component({
  selector: 'app-message-image',
  templateUrl: './message-image.html',
  styleUrl: './message-image.scss',
})
export class MessageImage {
  /** Base64 payload without a data URL prefix. */
  readonly media = input.required<string>();
  /** The name of the sender, or "You". */
  readonly sender = input.required<string>();
  readonly sentAt = input<string>();

  readonly loaded = output<ImageSize>();
  readonly opened = output();

  protected readonly url = computed(() => imageDataUrl(this.media()));
  protected readonly label = computed(() => {
    const subject = this.sender() === 'You' ? 'your image' : `image from ${this.sender()}`;
    return [`Open ${subject}`, imageTimeLabel(this.sentAt())].filter(Boolean).join(', ');
  });
  protected readonly failed = signal(false);

  protected reportSize({naturalWidth: width, naturalHeight: height}: HTMLImageElement): void {
    this.loaded.emit({width, height});
  }

  /** Enter held on the viewer's close button repeats here once focus returns, and would reopen it. */
  protected ignoreHeldEnter(event: Event): void {
    if ((event as KeyboardEvent).repeat) {
      event.preventDefault();
    }
  }
}
