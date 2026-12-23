/* eslint-disable */

export interface ChatResponse {
  favoritedAt?: (string | null);
  id?: string;
  lastMessage?: string;
  lastMessageTime?: string;
  name?: string;
  recipientId?: string;
  recipientOnline?: boolean;
  senderId?: string;
  pinnedMessageId?: (number | null);
  unreadCount?: number;
}
