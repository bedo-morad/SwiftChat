import {MessageResponse} from '../../services/models/message-response';

/** A message as the conversation shows it. One without an `id` is a text on its way to the server. */
export interface ShownMessage extends MessageResponse {
  /** Only on texts sent from here, and the same before and after they have an `id`. */
  key?: string;
}

/** Identifies a message for as long as it is shown. */
export function messageKey(message: ShownMessage): string | number | undefined {
  return message.key ?? message.id;
}
