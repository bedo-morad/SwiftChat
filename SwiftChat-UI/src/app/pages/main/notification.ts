export interface Notification {
  chatId?: string;
  messageId?: number;
  content?: string;
  senderId?: string;
  recipientId?: string;
  messageType?: 'TEXT' | 'IMAGE' | 'VIDEO' | 'AUDIO';
  type?: 'SEEN' | 'MESSAGE' | 'IMAGE' | 'VIDEO' | 'AUDIO' | 'TYPING' | 'DELETED' | 'EDIT' | 'PIN' | 'UNPIN';
  chatName?: string;
  media?: string;
  editedAt?: string;
  pinnedMessageId?: (number | null);
}
