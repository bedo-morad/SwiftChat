import {computed, signal} from '@angular/core';
import {ChatResponse} from '../../services/models/chat-response';
import {NewMessageEvent} from '../chat-event';
import {mergeChats} from './merge-chats';

/**
 * The user's chats and which one is open. The open chat is always listed.
 * Part of `ChatStore`, which makes the requests.
 */
export class LoadedChats {
  private readonly chats = signal<ChatResponse[]>([]);
  readonly list = this.chats.asReadonly();

  private readonly openId = signal<string | undefined>(undefined);
  readonly openChatId = this.openId.asReadonly();
  readonly openChat = computed(() => this.find(this.openId()));

  /** What changed on screen since the last request for the chats, by chat id. */
  private changes = new Map<string | undefined, Partial<ChatResponse>>();

  /** @param chat a listed chat, or one from the contact list, which has fewer fields */
  open(chat: ChatResponse): void {
    if (this.find(chat.id)) {
      this.changeOnScreen(chat.id, {recipientOnline: chat.recipientOnline});
    } else {
      this.chats.update(chats => [chat, ...chats]);
    }
    this.update(chat.id, {unreadCount: 0});
    this.openId.set(chat.id);
  }

  close(): void {
    this.openId.set(undefined);
  }

  find(chatId: string | undefined): ChatResponse | undefined {
    return this.chats().find(chat => chat.id === chatId);
  }

  /** Changes a chat on screen, and keeps that when the answer to a running request arrives. */
  update(chatId: string | undefined, changes: Partial<ChatResponse>): void {
    this.changes.set(chatId, {...this.changes.get(chatId), ...changes});
    this.changeOnScreen(chatId, changes);
  }

  /** Shows a new message in the list, and counts it as unread unless its chat is open. */
  receive(event: NewMessageEvent): void {
    const {chatId: id, senderId, recipientId, chatName: name} = event;
    if (!this.find(id)) {
      this.chats.update(chats => [{id, senderId, recipientId, name}, ...chats]);
    }
    this.update(id, {
      lastMessage: previewText(event),
      lastMessageTime: new Date().toString(),
      unreadCount: id === this.openId() ? 0 : (this.find(id)?.unreadCount ?? 0) + 1
    });
  }

  /**
   * Call it before every request for the chats, and `finishLoad` with the answer. The new
   * answer has what changed before, so only later changes are kept.
   *
   * @param unsaved a change on screen that is still being saved, so the answer may not have it
   */
  startLoad(unsaved: ChatResponse | null): void {
    this.changes = new Map(unsaved ? [[unsaved.id, unsaved]] : []);
  }

  finishLoad(loaded: ChatResponse[]): void {
    this.chats.update(chats => mergeChats(chats, loaded, this.changes, this.openId()));
  }

  private changeOnScreen(chatId: string | undefined, changes: Partial<ChatResponse>): void {
    this.chats.update(chats => chats.map(chat => chat.id === chatId ? {...chat, ...changes} : chat));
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
