import {DatePipe} from '@angular/common';
import {Component, input, output} from '@angular/core';
import {MessageResponse} from '../../../../services/models/message-response';
import {MessageEditor} from './message-editor/message-editor';
import {ImageSize, MessageImage} from './message-image/message-image';
import {MessageMenu} from './message-menu/message-menu';
import {VoiceBubble} from './voice-bubble/voice-bubble';

/** One message: its text, image or voice, and below that its time, check marks and menu button. */
@Component({
  selector: 'app-message-bubble',
  imports: [DatePipe, MessageEditor, MessageImage, MessageMenu, VoiceBubble],
  templateUrl: './message-bubble.html',
  styleUrl: './message-bubble.scss',
})
export class MessageBubble {
  /** Without an `id`, it is a text that is still being sent. */
  readonly message = input.required<MessageResponse>();
  /** Sent by the user. */
  readonly own = input.required<boolean>();
  /** The name of the sender, or "You". */
  readonly sender = input.required<string>();
  readonly pinned = input(false);
  readonly highlighted = input(false);
  /** Where the menu is open, or null while it is closed. */
  readonly menu = input<'above' | 'below' | null>(null);
  readonly editing = input(false);
  /** The edited text is on its way to the server. */
  readonly saving = input(false);
  /** Where a voice message sent from here can be played without loading it. */
  readonly localAudioUrl = input<string | null>(null);

  /** The menu button was pressed. Tells where the bubble is on screen, so that the menu can open where there is room. */
  readonly menuToggled = output<DOMRect>();
  readonly editChosen = output();
  readonly pinChosen = output();
  readonly deleteChosen = output();
  /** With the new text. */
  readonly editSaved = output<string>();
  readonly editCancelled = output();
  readonly imageLoaded = output<ImageSize>();
  readonly imageOpened = output();

  protected toggleMenu(event: Event, bubble: HTMLElement): void {
    event.stopPropagation(); // A click on the conversation closes the menu.
    this.menuToggled.emit(bubble.getBoundingClientRect());
  }
}
