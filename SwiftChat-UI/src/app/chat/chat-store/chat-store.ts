import {HttpErrorResponse} from '@angular/common/http';
import {computed, DestroyRef, inject, Injectable, OnDestroy, signal} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {finalize, firstValueFrom, Observable, Subscription, take, tap} from 'rxjs';
import {ChatResponse} from '../../services/models/chat-response';
import {MessageResponse} from '../../services/models/message-response';
import {ChatService} from '../../services/services/chat.service';
import {MessageService} from '../../services/services/message.service';
import {KeycloakService} from '../../utils/keycloak/keycloak-service';
import {ToastService} from '../../utils/toast/toast-service';
import {ChatEvent, DeletedEvent, EditEvent, NewMessageEvent, SeenEvent} from '../chat-event';
import {ChatSocket} from '../chat-socket';
import {Conversation} from './conversation';
import {LoadedChats} from './loaded-chats';
import {SendingText} from './merge-messages';
import {MessageSender} from './message-sender';
import {SeenMarker} from './seen-marker';
import {ShownMessage} from './shown-message';
import {TextQueue} from './text-queue';

interface RunningSends {
  count: number;
  /** The chat was seen meanwhile. */
  chatSeen: boolean;
  /** The one on its way. Left out when no message of the chat is known, as an older one could pass for it. */
  text?: SendingText;
}

/**
 * The chats, the open chat and its messages. Everything that changes them goes through
 * here: requests, their answers and live events. It knows nothing about the page, which
 * follows its signals. Provide it from the component that uses it, so that both end together.
 */
@Injectable()
export class ChatStore implements OnDestroy {
  private readonly chatService = inject(ChatService);
  private readonly messageService = inject(MessageService);
  private readonly messageSender = inject(MessageSender);
  private readonly keycloakService = inject(KeycloakService);
  private readonly socket = inject(ChatSocket);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly loadedChats = new LoadedChats();
  private readonly conversation = new Conversation();
  private readonly textQueue = new TextQueue();
  private readonly seenMarker = new SeenMarker(this.loadedChats.openChatId, () => this.applySeenByUser());

  readonly chats = this.loadedChats.list;
  readonly openChat = this.loadedChats.openChat;
  /** Prefer it when only the id matters: `openChat` changes with every preview. */
  readonly openChatId = this.loadedChats.openChatId;
  /** The messages of the open chat, oldest first, and then its texts that are still being sent. */
  readonly messages = computed(() => {
    const sent = this.conversation.messages();
    // A text is in both for a moment, before the queue goes on.
    const waiting = this.textQueue.texts(this.openChatId()).filter(({key}) => !sent.some(message => message.key === key));
    return waiting.length ? [...sent, ...waiting] : sent;
  });
  readonly pinnedMessage = computed(() => {
    const pinnedId = this.openChat()?.pinnedMessageId;
    return pinnedId == null ? undefined : this.messages().find(message => message.id === pinnedId);
  });

  /** The favorite on screen that is still being saved. */
  private readonly savingFavorite = signal<Pick<ChatResponse, 'id' | 'favoritedAt'> | null>(null);
  readonly favoritePending = computed(() => this.savingFavorite() !== null);
  private readonly pinRequested = signal(false);
  readonly pinPending = this.pinRequested.asReadonly();
  private readonly savingEditId = signal<number | null>(null);
  /** The message whose new text is being saved. */
  readonly pendingEditId = this.savingEditId.asReadonly();

  private chatsRequest = Subscription.EMPTY;
  /** Tells the user that the chats could not be loaded. Kept when a silent request replaces the one it was for. */
  private onChatsError: (() => void) | undefined;

  /** How many texts were sent from here, to give each one its key. */
  private textCount = 0;

  /** How often the server has marked received messages of an open chat as seen. */
  private timesSeen = 0;

  /** By chat id, only while messages are on their way to the server. */
  private readonly runningSends = new Map<string, RunningSends>();

  /** Loads the chats and follows the live events. Call it once. */
  start(): void {
    this.socket.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(event => this.apply(event));
    this.socket.reconnected.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.reload());
    this.socket.connect();
    this.loadChats(() => this.toast.error('Could not load conversations. Try again.'));
  }

  ngOnDestroy(): void {
    // Answers that are still to come then find no open chat to change.
    this.close();
  }

  /** @param chat a listed chat, or one from the contact list, which has fewer fields */
  open(chat: ChatResponse): void {
    const chatId = chat.id!;
    this.savingEditId.set(null);
    if (chatId !== this.openChatId()) {
      this.conversation.clear();
    }
    this.loadedChats.open(chat);
    this.loadMessages(chatId, () => this.toast.error('Could not load messages. Try again.'));
    this.seenMarker.mark();
  }

  close(): void {
    this.savingEditId.set(null);
    this.conversation.clear();
    this.loadedChats.close();
  }

  toggleFavorite(): void {
    const chat = this.openChat();
    if (!chat || this.favoritePending()) {
      return;
    }
    const chatId = chat.id!;
    const favorite = !chat.favoritedAt;
    const favoritedAt = favorite ? new Date().toISOString() : undefined;
    this.savingFavorite.set({id: chatId, favoritedAt});
    this.loadedChats.update(chatId, {favoritedAt});
    this.chatService.setFavorite({chatId, body: {favorite}}).subscribe({
      next: saved => {
        this.savingFavorite.set(null);
        this.loadedChats.update(chatId, {favoritedAt: saved.favoritedAt});
      },
      error: () => {
        this.savingFavorite.set(null);
        this.loadedChats.update(chatId, {favoritedAt: chat.favoritedAt});
        this.toast.error('Could not update favorite. Try again.');
      }
    });
  }

  togglePin(messageId: number): void {
    const chatId = this.openChatId();
    if (this.pinPending()) {
      return;
    }
    const pin = this.openChat()?.pinnedMessageId !== messageId;
    this.pinRequested.set(true);
    const request = pin
      ? this.messageService.pinMessage({messageId})
      : this.messageService.unpinMessage({messageId});
    request.subscribe({
      next: saved => {
        this.pinRequested.set(false);
        this.loadedChats.update(saved.chatId ?? chatId, {pinnedMessageId: saved.pinnedMessageId});
      },
      error: () => {
        this.pinRequested.set(false);
        this.toast.error(pin ? 'Could not pin message. Try again.' : 'Could not unpin message. Try again.');
      }
    });
  }

  editMessage(messageId: number, content: string): void {
    const chatId = this.openChatId();
    const finish = () => this.savingEditId.update(id => id === messageId ? null : id);
    this.savingEditId.set(messageId);
    this.messageService.editMessage({messageId, body: {content}}).subscribe({
      next: saved => {
        finish();
        if (this.openChatId() === chatId) {
          this.applyEdit(messageId, saved.content ?? content, saved.editedAt);
        }
      },
      error: () => {
        finish();
        this.toast.error('Could not edit message. Try again.');
      }
    });
  }

  /** Removes the message at once, and puts it back if that fails. */
  deleteMessage(messageId: number): void {
    const chatId = this.openChatId();
    const removed = this.messages().find(message => message.id === messageId);
    const wasPinned = this.openChat()?.pinnedMessageId === messageId;
    this.conversation.hide(messageId);
    if (wasPinned) {
      this.loadedChats.update(chatId, {pinnedMessageId: null});
    }
    this.messageService.deleteMessage({messageId}).subscribe({
      next: () => {
        this.conversation.remove(messageId);
        if (this.openChatId() === chatId) {
          this.loadChats();
        }
      },
      error: ({status}: HttpErrorResponse) => {
        if (status === 404) {
          this.conversation.remove(messageId);
        }
        if (!this.conversation.unhide(messageId)) {
          return; // Deleted after all. An event can tell so when only the answer got lost.
        }
        if (removed && this.openChatId() === chatId) {
          this.conversation.restore(removed);
        }
        if (wasPinned && this.loadedChats.find(chatId)?.pinnedMessageId == null) {
          this.loadedChats.update(chatId, {pinnedMessageId: messageId});
        }
        this.toast.error('Could not delete message. Try again.');
      }
    });
  }

  /**
   * Shows a text in the open chat at once, and sends it when those before it have arrived. The
   * result is what could not be sent, see `TextQueue`. That is no longer shown.
   */
  async sendText(content: string): Promise<string[]> {
    const chat = this.openChat();
    if (!chat) {
      return [content];
    }
    // Texts that wait count as well, so that the messages are not loaded again after each one.
    const sends = this.sendStarted(chat.id!);
    try {
      const newText = {...this.messageSender.unsentText(chat, content), key: `text-${++this.textCount}`};
      // Of the last text sent, for those that waited behind it: the chat may have been left by then.
      let previousId: number | undefined;
      const unsent = await this.textQueue.add(chat.id!, newText, async text => {
        const lastShown = this.openChatId() === chat.id ? this.conversation.messages().at(-1) : undefined;
        const newestId = lastShown?.id ?? previousId;
        sends.text = newestId === undefined ? undefined : {text, newestId};
        const sending = this.showWhenSent(chat, this.messageSender.text(chat, text));
        const sent = await firstValueFrom(sending, {defaultValue: null});
        sends.text = undefined;
        previousId = sent?.id;
        return sent !== null;
      });
      return unsent.map(text => text.content!);
    } finally {
      this.sendFinished(chat.id!);
    }
  }

  /** Sends an image to the open chat. */
  sendImage(file: File): void {
    const chat = this.openChat();
    if (chat) {
      this.showWhenSent(chat, this.messageSender.image(chat, file)).subscribe();
    }
  }

  /** @param chat the chat it was recorded for, which may no longer be open */
  sendVoice(chat: ChatResponse, audio: Blob): void {
    this.showWhenSent(chat, this.messageSender.voice(chat, audio), audio).subscribe();
  }

  /** Where a voice message sent from here can be played without loading it. */
  localAudioUrl(message: MessageResponse): string | null {
    return this.conversation.localAudioUrl(message);
  }

  /**
   * A request that is still running is cancelled, because the new answer is newer.
   *
   * @param onError not given after a live event, whose lost change the next load brings
   */
  private loadChats(onError?: () => void): void {
    this.chatsRequest.unsubscribe();
    this.onChatsError = onError ?? this.onChatsError;
    this.loadedChats.startLoad(this.savingFavorite());
    this.chatsRequest = this.chatService.getChatsByRecipientId().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: loaded => {
        this.onChatsError = undefined;
        this.loadedChats.finishLoad(loaded);
      },
      error: () => {
        this.onChatsError?.();
        this.onChatsError = undefined;
      }
    });
  }

  /** @param onError see `loadChats`. Not called once the chat is no longer open. */
  private loadMessages(chatId: string, onError = () => {}, onLoaded = (_: MessageResponse[]) => {}): void {
    const before = this.conversation.messages();
    // A slow answer must not replace the messages of a chat opened since.
    const isOpen = () => this.openChatId() === chatId;
    const timesSeen = this.timesSeen;
    this.messageService.getMessagesByChatId({chatId}).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: loaded => {
        if (isOpen()) {
          this.conversation.merge(before, loaded, this.runningSends.get(chatId)?.text);
          if (this.timesSeen !== timesSeen) {
            // The server may have read the messages just before it marked them.
            this.conversation.markSeenBy(this.keycloakService.userId);
          }
          onLoaded(loaded);
        }
      },
      error: () => isOpen() && onError()
    });
  }

  /** Events sent while disconnected are lost, so fetch what they would have changed. */
  private reload(): void {
    // Without a message, the user would not know that something is missing. One is enough.
    let failed = false;
    const onError = () => {
      if (!failed) {
        failed = true;
        this.toast.error('Could not load new messages. Try again.');
      }
    };
    this.loadChats(onError);
    const chatId = this.openChatId();
    if (chatId) {
      this.loadMessages(chatId, onError, loaded => this.seenMarker.markIfUnseen(loaded));
    }
  }

  private apply(event: ChatEvent): void {
    switch (event.type) {
      case 'MESSAGE':
      case 'IMAGE':
      case 'AUDIO':
        return this.applyNewMessage(event);
      case 'SEEN':
        return this.applySeenEvent(event);
      case 'EDIT':
        return this.applyEditEvent(event);
      case 'DELETED':
        return this.applyDeletedEvent(event);
      case 'PIN':
      case 'UNPIN':
        return this.loadedChats.update(event.chatId, {pinnedMessageId: event.pinnedMessageId});
    }
  }

  private applyNewMessage(event: NewMessageEvent): void {
    this.loadedChats.receive(event);
    if (event.chatId === this.openChatId()) {
      this.conversation.append({
        id: event.messageId,
        senderId: event.senderId,
        recipientId: event.recipientId,
        content: event.content,
        type: event.messageType,
        media: event.media,
        state: 'SENT',
        createdAt: new Date().toString()
      });
      this.seenMarker.mark();
    }
  }

  private applySeenByUser(): void {
    this.timesSeen++;
    this.conversation.markSeenBy(this.keycloakService.userId);
  }

  /** The other person has opened the chat. */
  private applySeenEvent({chatId, senderId}: SeenEvent): void {
    const sends = this.runningSends.get(chatId);
    if (sends) {
      sends.chatSeen = true;
    }
    if (chatId === this.openChatId()) {
      this.conversation.markSeenBy(senderId);
    }
  }

  private applyEditEvent({chatId, messageId, content, editedAt}: EditEvent): void {
    if (!chatId || chatId !== this.openChatId()) {
      this.loadChats();
    } else if (this.conversation.has(messageId)) {
      this.savingEditId.update(id => id === messageId ? null : id);
      this.applyEdit(messageId, content, editedAt);
    } else {
      // Not loaded yet. A running request may have read it before the edit.
      this.loadMessages(chatId);
    }
  }

  private applyDeletedEvent({chatId, messageId}: DeletedEvent): void {
    const isOpen = chatId === this.openChatId();
    const wasListed = this.conversation.has(messageId);
    this.conversation.remove(messageId);
    if (isOpen && this.openChat()?.pinnedMessageId === messageId) {
      this.loadedChats.update(chatId, {pinnedMessageId: null});
    }
    if (!isOpen || wasListed) {
      this.loadChats();
    }
  }

  private applyEdit(messageId: number, content: string, editedAt: string | undefined): void {
    this.conversation.edit(messageId, content, editedAt);
    const last = this.conversation.messages().at(-1);
    if (last?.id === messageId) {
      this.loadedChats.update(this.openChatId(), {lastMessage: content, lastMessageTime: last.createdAt});
    }
  }

  /**
   * Shows the message once it is sent. The chat list shows it too, unless a newer message came before
   * the answer. In a chat that was left meanwhile, it counts as the newest.
   */
  private showWhenSent({id}: ChatResponse, sending: Observable<ShownMessage>, audio?: Blob): Observable<ShownMessage> {
    const chatId = id!;
    this.sendStarted(chatId);
    return sending.pipe(
      take(1),
      tap(message => {
        const isOpen = chatId === this.openChatId();
        if (isOpen) {
          this.conversation.append(message, audio);
        }
        if (!isOpen || this.conversation.messages().at(-1)?.id === message.id) {
          this.loadedChats.update(chatId, {lastMessage: message.content, lastMessageTime: message.createdAt});
        }
      }),
      finalize(() => this.sendFinished(chatId)),
    );
  }

  private sendStarted(chatId: string): RunningSends {
    const sends = this.runningSends.get(chatId) ?? {count: 0, chatSeen: false};
    sends.count++;
    this.runningSends.set(chatId, sends);
    return sends;
  }

  private sendFinished(chatId: string): void {
    const sends = this.runningSends.get(chatId)!;
    sends.count--;
    if (sends.count > 0) {
      return;
    }
    this.runningSends.delete(chatId);
    if (sends.chatSeen && chatId === this.openChatId()) {
      // Seen may be the messages just sent or only earlier ones. The server knows.
      this.loadMessages(chatId);
    }
  }
}
