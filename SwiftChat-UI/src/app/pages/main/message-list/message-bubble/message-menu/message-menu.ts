import {Component, computed, input, output} from '@angular/core';
import {MessageResponse} from '../../../../../services/models/message-response';

/** The actions for one message. It opens above or below the bubble that it is in. */
@Component({
  selector: 'app-message-menu',
  templateUrl: './message-menu.html',
  styleUrl: './message-menu.scss',
})
export class MessageMenu {
  /** Sent by the user, who can then also delete it. */
  readonly own = input.required<boolean>();
  readonly type = input.required<MessageResponse['type']>();
  readonly pinned = input.required<boolean>();
  readonly above = input.required<boolean>();

  readonly editChosen = output();
  readonly pinChosen = output();
  readonly deleteChosen = output();

  protected readonly editable = computed(() => isEditable(this.own(), this.type()));
}

/** The height of the menu in pixels, needed before it is on screen. Its items are 44px high on phones. */
export function messageMenuHeight(own: boolean, type: MessageResponse['type'], isPhone: boolean): number {
  const [pinOnly, withDelete, withEdit] = isPhone ? [58, 111, 164] : [52, 100, 148];
  if (!own) {
    return pinOnly;
  }
  return isEditable(own, type) ? withEdit : withDelete;
}

function isEditable(own: boolean, type: MessageResponse['type']): boolean {
  return own && type === 'TEXT';
}
