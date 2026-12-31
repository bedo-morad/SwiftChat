import {Component, input, output} from '@angular/core';

/** The actions for one message. It opens above or below the bubble that it is in. */
@Component({
  selector: 'app-message-menu',
  templateUrl: './message-menu.html',
  styleUrl: './message-menu.scss',
})
export class MessageMenu {
  /** Sent by the user, who can then also delete it. */
  readonly own = input.required<boolean>();
  readonly editable = input.required<boolean>();
  readonly pinned = input.required<boolean>();
  readonly above = input.required<boolean>();

  readonly editChosen = output();
  readonly pinChosen = output();
  readonly deleteChosen = output();
}

/** The height of the menu in pixels, needed before it is on screen. Its items are 44px high on phones. */
export function messageMenuHeight(own: boolean, editable: boolean, isPhone: boolean): number {
  const [pinOnly, withDelete, withEdit] = isPhone ? [58, 111, 164] : [52, 100, 148];
  if (!own) {
    return pinOnly;
  }
  return editable ? withEdit : withDelete;
}
