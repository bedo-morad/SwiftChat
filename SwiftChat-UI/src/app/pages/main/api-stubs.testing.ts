import { of } from 'rxjs';
import { vi } from 'vitest';

import { ChatResponse } from '../../services/models/chat-response';
import { MessageResponse } from '../../services/models/message-response';
import { UserResponse } from '../../services/models/user-response';
import { ChatService } from '../../services/services/chat.service';
import { MessageService } from '../../services/services/message.service';
import { UserService } from '../../services/services/user.service';

/** Every request succeeds at once. A test can replace an answer with the usual mock functions. */
export function stubChatApi(chats: ChatResponse[]) {
  return {
    getChatsByRecipientId: vi.fn<ChatService['getChatsByRecipientId']>(() => of(structuredClone(chats))),
    createChat: vi.fn<ChatService['createChat']>(() => of({ response: 'created-chat' })),
    setFavorite: vi.fn<ChatService['setFavorite']>(({ body }) =>
      of({ favoritedAt: body.favorite ? '2026-01-02T10:00:00' : null })),
  };
}

/** @param messages the messages of each chat, by chat id */
export function stubMessageApi(messages: Record<string, MessageResponse[]>) {
  return {
    getMessagesByChatId: vi.fn<MessageService['getMessagesByChatId']>(({ chatId }) =>
      of(structuredClone(messages[chatId] ?? []))),
    setMessagesToSeen: vi.fn<MessageService['setMessagesToSeen']>(() => of(undefined)),
    saveMessage: vi.fn<MessageService['saveMessage']>(() => of({ id: 77 })),
    uploadMessage: vi.fn<MessageService['uploadMessage']>(() => of({ id: 78 })),
    editMessage: vi.fn<MessageService['editMessage']>(({ messageId, body }) =>
      of({ id: messageId, content: body.content, editedAt: '2026-01-01T11:30:00' })),
    deleteMessage: vi.fn<MessageService['deleteMessage']>(() => of(undefined)),
    pinMessage: vi.fn<MessageService['pinMessage']>(({ messageId }) => of({ chatId: 'chat-1', pinnedMessageId: messageId })),
    unpinMessage: vi.fn<MessageService['unpinMessage']>(() => of({ chatId: 'chat-1', pinnedMessageId: null })),
    getMessageMedia: vi.fn<MessageService['getMessageMedia']>(() => of(new Blob(['from the server']))),
  };
}

export function stubUserApi(users: UserResponse[]) {
  return { getAllUsersExceptSelf: vi.fn<UserService['getAllUsersExceptSelf']>(() => of(users)) };
}

export function stubKeycloak(userId: string) {
  return {
    keycloak: { tokenParsed: { sub: userId } },
    userId,
    getValidToken: vi.fn(async () => 'token-1'),
    logout: vi.fn(),
    accountManagement: vi.fn(),
  };
}
