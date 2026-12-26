import { ChatEvent } from '../../chat/chat-event';
import { ChatResponse } from '../../services/models/chat-response';
import { MessageResponse } from '../../services/models/message-response';
import { UserResponse } from '../../services/models/user-response';

export const ME = 'me';
const SENT_AT = '2026-01-01T10:00:00';

/** `chat-1` was started by the user, `chat-2` by the other person. */
export const ADA: ChatResponse = {
  id: 'chat-1', name: 'Ada Lovelace', senderId: ME, recipientId: 'ada',
  lastMessage: 'Hello', lastMessageTime: '2026-01-01T10:00:00', unreadCount: 2,
};
export const ALAN: ChatResponse = {
  id: 'chat-2', name: 'Alan Turing', senderId: 'alan', recipientId: ME,
  lastMessage: 'Hi', lastMessageTime: '2026-01-01T09:00:00', unreadCount: 1,
};
/** Not in a chat yet. */
export const KATHERINE: UserResponse = {
  id: 'katherine', firstName: 'Katherine', lastName: 'Johnson', online: true, lastSeen: SENT_AT,
};

type Fields = Partial<MessageResponse>;

export const theirs = (id: number, content = `text ${id}`, fields: Fields = {}): MessageResponse =>
  ({ id, content, type: 'TEXT', state: 'SENT', senderId: 'ada', recipientId: ME, createdAt: SENT_AT, ...fields });
export const mine = (id: number, content = `text ${id}`, fields: Fields = {}): MessageResponse =>
  theirs(id, content, { senderId: ME, recipientId: 'ada', ...fields });

const image = (id: number): Fields => ({ type: 'IMAGE', media: btoa(`image ${id}`) });
export const theirImage = (id: number) => theirs(id, 'Attachment', image(id));
export const myImage = (id: number) => mine(id, 'Attachment', image(id));
export const theirVoice = (id: number) => theirs(id, 'Voice message', { type: 'AUDIO' });
export const myVoice = (id: number) => mine(id, 'Voice message', { type: 'AUDIO' });

/** A live event. The people in it are filled in when left out: Ada wrote to the user. */
export type Incoming<E = ChatEvent> = E extends ChatEvent
  ? Omit<E, 'senderId' | 'recipientId' | 'chatName'> & Partial<E>
  : never;
