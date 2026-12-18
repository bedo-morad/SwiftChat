/* eslint-disable */

export interface MessageResponse {
  content?: string;
  createdAt?: string;
  editedAt?: string;
  id?: number;
  media?: string;
  recipientId?: string;
  senderId?: string;
  state?: 'SENT' | 'SEEN';
  type?: 'TEXT' | 'IMAGE' | 'AUDIO' | 'VIDEO';
}
