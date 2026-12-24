import {MessageResponse} from '../services/models/message-response';

interface EventParties {
  senderId: string;
  recipientId: string;
}

interface NewMessage extends EventParties {
  chatId: string;
  messageId: number;
  /** The sender's name, which is what the recipient sees as the chat's name. */
  chatName: string;
}

export interface TextMessageEvent extends NewMessage {
  type: 'MESSAGE';
  messageType?: MessageResponse['type'];
  content?: string;
  media?: undefined;
}

export interface ImageMessageEvent extends NewMessage {
  type: 'IMAGE';
  messageType: 'IMAGE';
  content?: undefined;
  /** The image file as base64. */
  media: string;
}

/** The audio is not included, only a separate request returns it. */
export interface AudioMessageEvent extends NewMessage {
  type: 'AUDIO';
  messageType: 'AUDIO';
  content?: undefined;
  media?: undefined;
}

export interface SeenEvent extends EventParties {
  type: 'SEEN';
  chatId: string;
}

export interface TypingEvent extends EventParties {
  type: 'TYPING';
  chatId: string;
}

export interface DeletedEvent extends EventParties {
  type: 'DELETED';
  chatId?: string;
  messageId: number;
}

export interface EditEvent extends EventParties {
  type: 'EDIT';
  chatId?: string;
  messageId: number;
  messageType: 'TEXT';
  content: string;
  editedAt: string;
}

export interface PinEvent extends EventParties {
  type: 'PIN';
  chatId: string;
  messageId: number;
  pinnedMessageId: number;
}

export interface UnpinEvent extends EventParties {
  type: 'UNPIN';
  chatId: string;
  /** The message that was asked to be unpinned. */
  messageId: number;
  /** Set when another message is pinned, which then stays pinned. */
  pinnedMessageId: number | null;
}

export type NewMessageEvent = TextMessageEvent | ImageMessageEvent | AudioMessageEvent;

/**
 * What the backend sends to a user, see its `Notification` class. That class has one
 * set of fields for every type, so a field that is missing or optional here arrives as
 * null. The backend also has a VIDEO type, but never sends it.
 */
export type ChatEvent =
  | NewMessageEvent
  | SeenEvent
  | TypingEvent
  | DeletedEvent
  | EditEvent
  | PinEvent
  | UnpinEvent;
