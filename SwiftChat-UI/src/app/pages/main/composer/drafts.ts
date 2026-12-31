import {Injectable, signal} from '@angular/core';

/**
 * The text that is in the message box and not sent yet, kept in memory only. Closing a chat
 * on a phone destroys the composer, so provide this from the page around it.
 */
@Injectable()
export class Drafts {
  readonly text = signal('');
}
