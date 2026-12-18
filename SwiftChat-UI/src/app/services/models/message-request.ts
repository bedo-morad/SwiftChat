/* eslint-disable */

export interface MessageRequest {
  chatId?: string;
  content?: string;
  messageType?: 'TEXT' | 'IMAGE' | 'AUDIO' | 'VIDEO';
  recipientId?: string;
  senderId?: string;
}
