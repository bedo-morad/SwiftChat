import {computed, signal} from '@angular/core';
import {ChatResponse} from '../../services/models/chat-response';
import {NewMessageEvent} from '../chat-event';
import {mergeChats} from './merge-chats';

/** A request for the chats that is still running. */
interface ChatsLoad {
  /** What changed on screen since it started, by chat id. Its answer may not have it yet. */
  readonly changes: Map<string | undefined, Partial<ChatResponse>>;
  /** Whether a message was counted as unread since then. */
  countedUnread: boolean;
}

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

  /** In the order they started. A failed one goes with the next answer. */
  private readonly loads = new Set<ChatsLoad>();

  /** @param chat a listed chat, or one from the contact list, which has fewer fields */
  open(chat: ChatResponse): void {
    if (this.find(chat.id)) {
      this.change(chat.id, {recipientOnline: chat.recipientOnline});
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

  /** The new values also outlast the answers to loads that are running. */
  update(chatId: string | undefined, changes: Partial<ChatResponse>): void {
    this.loads.forEach(load => load.changes.set(chatId, {...load.changes.get(chatId), ...changes}));
    this.change(chatId, changes);
  }

  /** Shows a new message in the list, and counts it as unread unless its chat is open. */
  receive(event: NewMessageEvent): void {
    const {chatId: id, senderId, recipientId, chatName: name} = event;
    if (!this.find(id)) {
      this.chats.update(chats => [{id, senderId, recipientId, name}, ...chats]);
    }
    this.update(id, {lastMessage: previewText(event), lastMessageTime: new Date().toString()});
    if (id !== this.openId()) {
      this.update(id, {unreadCount: (this.find(id)?.unreadCount ?? 0) + 1});
      this.loads.forEach(load => load.countedUnread = true);
    }
  }

  /**
   * Call it before requesting the chats, and `finishLoad` with the answer.
   *
   * @param unsaved a change on screen that is still being saved, so the answer may not have it
   */
  startLoad(unsaved: ChatResponse | null): ChatsLoad {
    const load = {changes: new Map(unsaved ? [[unsaved.id, unsaved]] : []), countedUnread: false};
    this.loads.add(load);
    return load;
  }

  /**
   * Does nothing when a request that started later has been answered already.
   *
   * @returns whether unread counts may be wrong, because a message was counted on top of
   *   the old number and nobody knows whether the loaded one includes it
   */
  finishLoad(load: ChatsLoad, loaded: ChatResponse[]): boolean {
    if (!this.loads.has(load)) {
      return false;
    }
    for (const started of this.loads) {
      this.loads.delete(started);
      if (started === load) {
        break;
      }
    }
    this.chats.update(chats => mergeChats(chats, loaded, load.changes, this.openId()));
    return load.countedUnread;
  }

  private change(chatId: string | undefined, changes: Partial<ChatResponse>): void {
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
