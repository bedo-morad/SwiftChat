import {computed, signal} from '@angular/core';
import {ChatResponse} from '../services/models/chat-response';
import {NewMessageEvent} from './chat-event';
import {mergeChats} from './merge-chats';

/**
 * The user's chats and which one is open. The open chat is always listed.
 * Part of `ChatStore`, which makes the requests.
 */
export class Chats {
  private readonly chats = signal<ChatResponse[]>([]);
  readonly list = this.chats.asReadonly();

  private readonly openId = signal<string | undefined>(undefined);
  readonly openChatId = this.openId.asReadonly();
  readonly openChat = computed(() => this.find(this.openId()));

  /** @param chat a listed chat, or one from the contact list, which has fewer fields */
  open(chat: ChatResponse): void {
    if (this.find(chat.id)) {
      const {recipientOnline, pinnedMessageId} = chat;
      this.update(chat.id, {recipientOnline, pinnedMessageId, unreadCount: 0});
    } else {
      this.chats.update(chats => [{...chat, unreadCount: 0}, ...chats]);
    }
    this.openId.set(chat.id);
  }

  close(): void {
    this.openId.set(undefined);
  }

  find(chatId: string | undefined): ChatResponse | undefined {
    return this.chats().find(chat => chat.id === chatId);
  }

  update(chatId: string | undefined, changes: Partial<ChatResponse>): void {
    this.chats.update(chats => chats.map(chat => chat.id === chatId ? {...chat, ...changes} : chat));
  }

  /** Shows a new message in the list, and counts it as unread unless its chat is open. */
  receive(event: NewMessageEvent): void {
    const {chatId: id, senderId, recipientId, chatName: name} = event;
    const lastMessage = previewText(event);
    const lastMessageTime = new Date().toString();
    const chat = this.find(id);
    if (chat) {
      const unreadCount = id === this.openId() ? chat.unreadCount : (chat.unreadCount ?? 0) + 1;
      this.update(id, {lastMessage, lastMessageTime, unreadCount});
    } else if (event.type !== 'IMAGE') {
      this.chats.update(chats =>
        [{id, senderId, recipientId, name, lastMessage, lastMessageTime, unreadCount: 1}, ...chats]);
    }
  }

  /** @param before the chats when the request for `loaded` started */
  merge(before: ChatResponse[], loaded: ChatResponse[]): void {
    this.chats.update(chats => mergeChats(before, chats, loaded, this.openId()));
  }
}

function previewText(event: NewMessageEvent): string | undefined {
  switch (event.type) {
    case 'MESSAGE':
      return event.content;
    case 'IMAGE':
      return 'Attachment';
    case 'AUDIO':
      return 'Voice message';
  }
}
