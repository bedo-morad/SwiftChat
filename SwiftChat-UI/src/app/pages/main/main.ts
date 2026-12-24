import {afterNextRender, afterRenderEffect, Component, computed, ElementRef, inject, Injector, OnDestroy, OnInit, signal, untracked, viewChild, ViewChild} from '@angular/core';
import {ChatList} from '../chat-list/chat-list';
import {ChatResponse} from '../../services/models/chat-response';
import {ChatService} from '../../services/services/chat.service';
import {KeycloakService} from '../../utils/keycloak/keycloak-service';
import {MessageService} from '../../services/services/message.service';
import {MessageResponse} from '../../services/models/message-response';
import {DatePipe} from '@angular/common';
import {PickerComponent} from '@ctrl/ngx-emoji-mart';
import {FormsModule} from '@angular/forms';
import {EmojiData} from '@ctrl/ngx-emoji-mart/ngx-emoji';
import {MessageRequest} from '../../services/models/message-request';
import SockJS from 'sockjs-client';
import {Stomp} from 'stompjs/lib/stomp.js';
import {Notification} from './notification';
import {PhoneNavigation} from './phone-navigation';
import {ToastService} from '../../utils/toast/toast-service';
import {VoiceBubble} from './voice-bubble/voice-bubble';
import {ImageViewer, ViewerImage} from './image-viewer/image-viewer';
import {mergeMessages} from './merge-messages';
import {StickToBottom} from './stick-to-bottom';
import {imageDataUrl, imageTimeLabel, isSupportedImage} from '../../utils/image-attachment';
import {
  formatRecordingTimer as formatRecordingTimerUtil,
  selectRecorderMimeType
} from '../../utils/voice-recorder';
import {config} from '../../config';

// Names of the phone screens that can cover the chat list, see openScreens.
const CONTACTS_SCREEN = 'contacts';
const CHAT_SCREEN = 'chat:';
const DIALOG_SCREEN = 'dialog';
const TYPING_SEND_INTERVAL_MS = 2000;
const TYPING_EXPIRY_MS = 3000;
const SOCKET_RETRY_MS = 5000;
const RECORDING_LIMIT_MS = 30 * 60 * 1000;
const RECORDING_TICK_MS = 250;
// Same as spring.servlet.multipart.max-file-size. Checked here because the server
// closes the connection on a larger file, so no status reaches the browser.
const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
const IMAGE_TOO_LARGE_MESSAGE = 'Images can be up to 50 MB';
const UNSUPPORTED_IMAGE_MESSAGE = 'Only JPG, PNG, GIF and WebP images can be sent';
const IMAGE_SEND_FAILED_MESSAGE = 'Could not send image. Try again.';

@Component({
  selector: 'app-main',
  imports: [
    ChatList,
    DatePipe,
    PickerComponent,
    FormsModule,
    VoiceBubble,
    ImageViewer,
    StickToBottom
  ],
  templateUrl: './main.html',
  styleUrls: ['./main.scss', './message-actions.scss', './main-phone.scss'],
  providers: [PhoneNavigation],
})
export class Main implements OnInit, OnDestroy {

  chats = signal<Array<ChatResponse>>([]);
  selectedChat = signal<ChatResponse>({});
  chatMessages = signal<MessageResponse[]>([]);
  typingChats = signal<Set<string>>(new Set<string>());
  showEmojis = signal(false);
  favoritePending = signal(false);
  openMenuMessageId = signal<number | null>(null);
  menuAbove = signal(false);
  deleteCandidate = signal<MessageResponse | null>(null);
  editingMessageId = signal<number | null>(null);
  editPending = signal(false);
  pendingEditMessageId = signal<number | null>(null);
  pinnedMessageId = signal<number | null>(null);
  pendingPinMessageId = signal<number | null>(null);
  highlightedMessageId = signal<number | null>(null);
  openImageId = signal<number | null>(null);
  // Outcome of each attachment's <img> load, by message id. Ids are unique across
  // chats, and a kept <img> does not load again, so these survive chat switches.
  private imageSizes = signal<ReadonlyMap<number, {width: number; height: number}>>(new Map());
  protected failedImageIds = signal<ReadonlySet<number | undefined>>(new Set());
  protected viewerImages = computed<ViewerImage[]>(() => {
    const sizes = this.imageSizes();
    return this.chatMessages().flatMap(message => {
      const size = message.id != null ? sizes.get(message.id) : undefined;
      return size && message.media
        ? [{id: message.id!, media: message.media, ...size, sender: this.senderName(message), sentAt: message.createdAt}]
        : [];
    });
  });
  editDraft = '';
  private suppressScrollUntil = 0;
  // Key of the chat/message-list state we last auto-scrolled for. Opening/closing
  // the message menu (or any other unrelated change) must not move the stream.
  private lastAutoScrollKey = '';
  private highlightTimer: ReturnType<typeof setTimeout> | null = null;
  recordingState = signal<'idle' | 'recording' | 'paused' | 'limit'>('idle');
  recordingElapsedMs = signal(0);
  readonly recordingBars: number[] = Array.from({length: 36}, (_, i) => 8 + ((i * 5 + 3) % 13));
  private localAudioUrls = new WeakMap<object, string>();
  private readonly localAudioObjectUrls = new Set<string>();
  private recordGeneration = 0;
  private mediaRecorder: MediaRecorder | null = null;
  private mediaStream: MediaStream | null = null;
  private recordedChunks: BlobPart[] = [];
  private recorderMimeType = '';
  private accumulatedMs = 0;
  private segmentStartedAt = 0;
  private recordingInterval: ReturnType<typeof setInterval> | null = null;
  private sendOnStop = false;
  private recordedBlob: Blob | null = null;
  private capturedChatId: string | undefined;
  messageContent = ''
  socketClient: any = null;
  @ViewChild('scrollableDiv') scrollableDiv!: ElementRef<HTMLDivElement>;
  @ViewChild(StickToBottom) private stickToBottom?: StickToBottom;
  @ViewChild('deleteCancelButton') deleteCancelButton?: ElementRef<HTMLButtonElement>;
  @ViewChild('editTextarea') editTextarea?: ElementRef<HTMLTextAreaElement>;
  private socketRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;
  // Kept so that a list requested before a deletion cannot bring the message back.
  private readonly deletedMessageIds = new Set<number>();
  private typingTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private lastTypingSentAt = 0;
  protected readonly phone = inject(PhoneNavigation);
  private readonly injector = inject(Injector);
  private readonly chatList = viewChild.required(ChatList);
  private readonly chatHeading = viewChild<ElementRef<HTMLElement>>('chatHeading');
  private readonly openScreens = computed(() => [
    ...(this.chatList().searchNewContact() ? [CONTACTS_SCREEN] : []),
    ...(this.selectedChat().id ? [CHAT_SCREEN + this.selectedChat().id] : []),
    ...(this.openImageId() != null || this.deleteCandidate() ? [DIALOG_SCREEN] : []),
  ]);

  constructor(
    private chatService: ChatService,
    private keycloakService: KeycloakService,
    private messageService: MessageService,
    private toast: ToastService
  ) {
    // Auto-scroll only when the conversation or its message list actually changes
    // (open/switch chat, new/removed message). Previously ngAfterViewChecked ran
    // scrollBottom() on every change detection, so merely opening the ⋯ menu
    // (a signal change) jumped the stream to the bottom. This effect tracks only
    // selectedChat/chatMessages, so menu open/close never re-triggers it.
    afterRenderEffect(() => {
      const chatId = this.selectedChat().id ?? '';
      const messages = this.chatMessages();
      if (!this.scrollableDiv?.nativeElement) {
        return;
      }
      const lastId = messages[messages.length - 1]?.id ?? '';
      const key = `${chatId}|${messages.length}|${lastId}`;
      if (key !== this.lastAutoScrollKey) {
        this.lastAutoScrollKey = key;
        this.scrollBottom();
      }
    });

    this.phone.connect(this.openScreens, screens => this.closeOtherScreens(screens));
    // Crossing the phone width hides the list next to an open chat, or removes the back
    // button. Don't lose the focus with them.
    afterRenderEffect(() => {
      const isPhone = this.phone.isPhone();
      if (untracked(this.selectedChat).id) {
        const focused = document.activeElement;
        if (!focused || focused === document.body || (isPhone && focused.closest('.utility-rail, .list-panel'))) {
          untracked(this.chatHeading)?.nativeElement.focus();
        }
      }
    });
  }

  ngOnDestroy(): void {
    if (this.highlightTimer) {
      clearTimeout(this.highlightTimer);
    }
    this.recordGeneration++;
    this.cancelRecording();
    this.revokeLocalAudioUrls();
    this.typingTimers.forEach(timer => clearTimeout(timer));
    this.typingTimers.clear();
    this.destroyed = true;
    if (this.socketRetryTimer) {
      clearTimeout(this.socketRetryTimer);
    }
    const client = this.socketClient;
    this.socketClient = null;
    if (client?.connected) {
      client.disconnect();
    } else {
      client?.ws.close();
    }
  }

  ngOnInit(): void {
    this.initWebSocket();
    this.getAllChats();
  }

  private getAllChats(): void {
    const chatsBefore = this.chats();
    this.chatService.getChatsByRecipientId()
      .subscribe({
        next: (res) => {
          const chatId = this.selectedChat().id;
          const pinIn = (chats: ChatResponse[]) => chats.find(chat => chat.id === chatId)?.pinnedMessageId ?? null;
          const pinBefore = pinIn(chatsBefore);
          const pinNow = pinIn(this.chats());
          this.chats.set(res.map(chat => chat.id === chatId ? {...chat, unreadCount: 0} : chat));
          if (res.some(chat => chat.id === chatId)) {
            // A pin changed while the request was running is newer than its answer.
            this.applyPinnedMessageId(chatId, pinNow === pinBefore ? pinIn(res) : pinNow);
          }
        }
      })
  }

  protected logout() {
    this.keycloakService.logout();
  }

  protected userProfile() {
    this.keycloakService.accountManagement();
  }

  protected chatSelected(chatResponse: ChatResponse) {
    this.cancelEdit(true);
    this.cancelRecording();
    this.revokeLocalAudioUrls();
    this.lastTypingSentAt = 0;
    const knownChat = this.chats().find(chat => chat.id === chatResponse.id);
    const selectedChat = knownChat
      ? {...chatResponse, favoritedAt: knownChat.favoritedAt ?? chatResponse.favoritedAt}
      : chatResponse;
    if (selectedChat.id !== this.selectedChat().id) {
      // Do not show the previous chat's messages under the new contact while
      // loading. This also closes the image viewer, whose image is now gone.
      this.chatMessages.set([]);
      this.suppressScrollUntil = 0;
    }
    this.selectedChat.set(selectedChat);
    this.pinnedMessageId.set(selectedChat.pinnedMessageId ?? null);
    this.highlightedMessageId.set(null);
    this.closeMessageMenu();
    this.chats.update(chats => chats.some(chat => chat.id === selectedChat.id)
      ? chats.map(chat => chat.id === selectedChat.id ? {...chat, unreadCount: 0} : chat)
      : [{...selectedChat, unreadCount: 0}, ...chats]
    );
    this.getAllChatMessages(selectedChat.id as string);
    this.setMessagesToSeen()
    this.selectedChat.update(chat => ({...chat, unreadCount: 0}));
    if (this.phone.isPhone()) {
      // Not the message box: that would open the keyboard over the conversation.
      afterNextRender(() => this.chatHeading()?.nativeElement.focus(), {injector: this.injector});
    }
  }

  /**
   * Returns to the chat list on phones. Leaves the chat like switching to another one
   * does. With no chat selected, its new messages count as unread and stay unseen.
   */
  protected closeChat(): void {
    const chatId = this.selectedChat().id;
    this.cancelEdit(true);
    this.cancelRecording();
    this.revokeLocalAudioUrls();
    this.closeMessageMenu();
    this.cancelDelete();
    this.openImageId.set(null);
    this.showEmojis.set(false);
    this.pinnedMessageId.set(null);
    this.highlightedMessageId.set(null);
    this.chatMessages.set([]);
    this.selectedChat.set({});
    afterNextRender(() => this.chatList().focusChat(chatId), {injector: this.injector});
  }

  /** Follows the browser's Back on phones. Never opens a chat: that would mark it as seen. */
  private closeOtherScreens(screens: readonly string[]): void {
    if (!screens.includes(DIALOG_SCREEN)) {
      this.cancelDelete();
      this.closeImageViewer();
    }
    if (!screens.includes(CONTACTS_SCREEN) && this.chatList().searchNewContact()) {
      this.chatList().searchNewContact.set(false);
      afterNextRender(() => this.chatList().focusChat(undefined), {injector: this.injector});
    }
    const chatId = this.selectedChat().id;
    if (chatId && !screens.includes(CHAT_SCREEN + chatId)) {
      this.closeChat();
    }
  }

  protected toggleFavorite(): void {
    const chat = this.selectedChat();
    const chatId = chat.id;
    if (!chatId || this.favoritePending()) {
      return;
    }
    const wasFavorite = !!chat.favoritedAt;
    const optimisticValue = wasFavorite ? undefined : new Date().toISOString();
    this.favoritePending.set(true);
    this.applyFavorite(chatId, optimisticValue);
    this.chatService.setFavorite({
      chatId,
      body: {favorite: !wasFavorite}
    }).subscribe({
      next: (res) => {
        this.applyFavorite(chatId, res.favoritedAt ?? undefined);
        this.favoritePending.set(false);
      },
      error: () => {
        this.applyFavorite(chatId, chat.favoritedAt ?? undefined);
        this.toast.error('Could not update favorite. Try again.');
        this.favoritePending.set(false);
      }
    });
  }

  private applyFavorite(chatId: string, favoritedAt: string | undefined): void {
    this.selectedChat.update(chat => chat.id === chatId ? {...chat, favoritedAt} : chat);
    this.chats.update(chats => chats.map(chat => chat.id === chatId ? {...chat, favoritedAt} : chat));
  }

  private getAllChatMessages(chatId: string) {
    const before = this.chatMessages();
    this.messageService.getMessagesByChatId({
      'chatId': chatId,
    }).subscribe({
      next: (messages) => {
        // A slow response must not replace the messages of a chat opened since.
        if (this.selectedChat().id === chatId) {
          const current = this.chatMessages();
          const merged = mergeMessages(before, current, messages, this.deletedMessageIds);
          this.keepLocalAudio(current, merged);
          this.chatMessages.set(merged);
        }
      }
    })
  }

  private keepLocalAudio(from: MessageResponse[], to: MessageResponse[]): void {
    for (const message of from) {
      const url = this.localAudioUrls.get(message);
      const replacement = url && to.find(candidate => candidate.id === message.id);
      if (replacement) {
        this.localAudioUrls.set(replacement, url);
      }
    }
  }

  /** The message may already be listed, when a reload finished before its notification or response. */
  private appendMessage(message: MessageResponse): void {
    this.chatMessages.update(messages =>
      message.id != null && messages.some(listed => listed.id === message.id) ? messages : [...messages, message]
    );
  }

  private setMessagesToSeen() {
    this.messageService.setMessagesToSeen({
      'chatId': this.selectedChat().id as string
    }).subscribe({
      next: () => {
      }
    })
  }

  isSelfMessage(message: MessageResponse): boolean {
    return message.senderId === this.keycloakService.userId;
  }

  private senderName(message: MessageResponse): string {
    return this.isSelfMessage(message) ? 'You' : (this.selectedChat().name ?? 'Unknown');
  }

  protected imageButtonLabel(message: MessageResponse): string {
    const subject = this.isSelfMessage(message) ? 'your image' : `image from ${this.senderName(message)}`;
    return [`Open ${subject}`, imageTimeLabel(message.createdAt)].filter(Boolean).join(', ');
  }

  protected onImageLoad(message: MessageResponse, event: Event): void {
    const {naturalWidth: width, naturalHeight: height} = event.target as HTMLImageElement;
    if (message.id != null) {
      this.imageSizes.update(sizes => new Map(sizes).set(message.id!, {width, height}));
    }
  }

  protected onImageError(message: MessageResponse): void {
    this.failedImageIds.update(ids => new Set(ids).add(message.id));
  }

  protected openImageViewer(message: MessageResponse): void {
    if (this.viewerImages().some(image => image.id === message.id)) {
      this.openImageId.set(message.id!);
    }
  }

  /** Enter held on the viewer's close button repeats here once focus returns, and would reopen it. */
  protected ignoreHeldEnter(event: Event): void {
    if ((event as KeyboardEvent).repeat) {
      event.preventDefault();
    }
  }

  protected closeImageViewer(): void {
    const openedFrom = this.openImageId();
    if (openedFrom == null) {
      return;
    }
    this.openImageId.set(null);
    // Once the modal is gone, return focus to the image that opened it, or to the
    // conversation if that message was deleted meanwhile.
    setTimeout(() => {
      const stream = this.scrollableDiv?.nativeElement;
      const opener = stream?.querySelector<HTMLElement>(`[data-message-id="${openedFrom}"] .message-image-button`);
      (opener ?? stream)?.focus({preventScroll: true});
    }, 0);
  }

  isMenuFor(message: MessageResponse): boolean {
    return message.id != null && this.openMenuMessageId() === message.id;
  }

  protected toggleMessageMenu(message: MessageResponse, event: MouseEvent): void {
    event.stopPropagation();
    if (message.id == null) {
      return;
    }
    if (this.isMenuFor(message)) {
      this.closeMessageMenu();
      return;
    }
    this.menuAbove.set(this.shouldOpenMenuAbove(event, message));
    this.openMenuMessageId.set(message.id);
  }

  protected closeMessageMenu(): void {
    this.openMenuMessageId.set(null);
  }

  protected isPinned(message: MessageResponse): boolean {
    return message.id != null && this.pinnedMessageId() != null && this.pinnedMessageId() === message.id;
  }

  protected pinnedMessage(): MessageResponse | null {
    const pinnedId = this.pinnedMessageId();
    if (pinnedId == null) {
      return null;
    }
    return this.chatMessages().find(message => message.id === pinnedId) ?? null;
  }

  protected pinnedSnippet(message: MessageResponse): string {
    if (message.type === 'IMAGE') {
      return 'Attachment';
    }
    if (message.type === 'AUDIO') {
      return 'Voice message';
    }
    if (message.type === 'VIDEO') {
      return 'Video';
    }
    return message.content ?? '';
  }

  protected jumpToPinnedMessage(): void {
    const pinned = this.pinnedMessage();
    if (!pinned || pinned.id == null) {
      return;
    }
    const element = this.scrollableDiv?.nativeElement.querySelector<HTMLElement>(`[data-message-id="${pinned.id}"]`);
    if (element) {
      this.stickToBottom?.scrollToElement(element);
    }
    this.suppressScrollUntil = Date.now() + 1500;
    this.highlightedMessageId.set(pinned.id);
    if (this.highlightTimer) {
      clearTimeout(this.highlightTimer);
    }
    this.highlightTimer = setTimeout(() => this.highlightedMessageId.set(null), 1500);
  }

  private applyPinnedMessageId(chatId: string | undefined, pinnedId: number | null | undefined): void {
    if (!chatId) {
      return;
    }
    const normalized = pinnedId ?? null;
    if (this.selectedChat().id === chatId) {
      this.pinnedMessageId.set(normalized);
      this.selectedChat.update(chat => ({...chat, pinnedMessageId: normalized}));
    }
    this.chats.update(chats => chats.map(chat => chat.id === chatId ? {...chat, pinnedMessageId: normalized} : chat));
  }

  protected togglePinMessage(message: MessageResponse): void {
    const messageId = message.id;
    if (messageId == null || this.pendingPinMessageId() != null) {
      return;
    }
    const chatId = this.selectedChat().id;
    const pinning = !this.isPinned(message);
    this.closeMessageMenu();
    this.pendingPinMessageId.set(messageId);
    const request = pinning
      ? this.messageService.pinMessage({messageId})
      : this.messageService.unpinMessage({messageId});
    request.subscribe({
      next: (res) => {
        if (this.pendingPinMessageId() === messageId) {
          this.pendingPinMessageId.set(null);
        }
        this.applyPinnedMessageId(res?.chatId ?? chatId, res?.pinnedMessageId ?? null);
      },
      error: () => {
        if (this.pendingPinMessageId() === messageId) {
          this.pendingPinMessageId.set(null);
        }
        this.toast.error(pinning ? 'Could not pin message. Try again.' : 'Could not unpin message. Try again.');
      }
    });
  }

  protected onEscape(): void {
    if (this.deleteCandidate()) {
      this.cancelDelete();
    } else if (this.editingMessageId() != null) {
      this.cancelEdit();
    } else {
      this.closeMessageMenu();
    }
  }

  isEditing(message: MessageResponse): boolean {
    return message.id != null && this.editingMessageId() === message.id;
  }

  protected startEdit(message: MessageResponse): void {
    if (message.id == null) {
      return;
    }
    if (this.pendingEditMessageId() === message.id) {
      return;
    }
    this.closeMessageMenu();
    this.editDraft = message.content ?? '';
    this.editingMessageId.set(message.id);
    setTimeout(() => {
      const textarea = this.editTextarea?.nativeElement;
      if (textarea) {
        textarea.focus({preventScroll: true});
        textarea.select();
      }
    }, 0);
  }

  private setEditPending(messageId: number | null): void {
    this.pendingEditMessageId.set(messageId);
    this.editPending.set(messageId != null);
  }

  protected isCurrentEditPending(): boolean {
    const pendingId = this.pendingEditMessageId();
    return pendingId != null && pendingId === this.editingMessageId();
  }

  protected cancelEdit(force = false): void {
    const editingId = this.editingMessageId();
    if (!force && editingId != null && this.pendingEditMessageId() === editingId) {
      return;
    }
    if (editingId != null && this.pendingEditMessageId() === editingId) {
      this.setEditPending(null);
    }
    this.editingMessageId.set(null);
    this.editDraft = '';
  }

  protected onEditKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.cancelEdit();
    } else if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.saveEdit();
    }
  }

  protected saveEdit(): void {
    const messageId = this.editingMessageId();
    if (messageId == null || this.pendingEditMessageId() === messageId) {
      return;
    }
    const draft = this.editDraft;
    if (!draft.trim()) {
      return;
    }
    const messages = this.chatMessages();
    const index = messages.findIndex(message => message.id === messageId);
    if (index < 0) {
      this.cancelEdit(true);
      return;
    }
    if (draft === messages[index].content) {
      this.cancelEdit(true);
      return;
    }
    const chatId = this.selectedChat().id;
    const wasLast = index === messages.length - 1;
    this.setEditPending(messageId);
    this.messageService.editMessage({
      messageId,
      body: {content: draft}
    }).subscribe({
      next: (res) => {
        if (this.pendingEditMessageId() === messageId) {
          this.setEditPending(null);
        }
        const newContent = res?.content ?? draft;
        const editedAt = res?.editedAt;
        this.chatMessages.update(current => current.map(message =>
          message.id === messageId ? {...message, content: newContent, editedAt} : message
        ));
        if (wasLast && chatId && this.selectedChat().id === chatId) {
          this.selectedChat.update(chat => ({...chat, lastMessage: newContent, lastMessageTime: new Date().toString()}));
          this.updateChatPreview(chatId, newContent, false);
        }
        if (this.editingMessageId() === messageId) {
          this.cancelEdit(true);
        }
      },
      error: () => {
        if (this.pendingEditMessageId() === messageId) {
          this.setEditPending(null);
        }
        this.toast.error('Could not edit message. Try again.');
      }
    });
  }

  protected openDeleteConfirm(message: MessageResponse): void {
    this.closeMessageMenu();
    this.deleteCandidate.set(message);
    setTimeout(() => this.deleteCancelButton?.nativeElement.focus({preventScroll: true}), 0);
  }

  protected cancelDelete(): void {
    this.deleteCandidate.set(null);
  }

  protected confirmDelete(): void {
    const candidate = this.deleteCandidate();
    const messageId = candidate?.id;
    if (!candidate || messageId == null) {
      return;
    }
    const chatId = this.selectedChat().id;
    const index = this.chatMessages().findIndex(message => message.id === messageId);
    const removed = index >= 0 ? this.chatMessages()[index] : null;
    const wasPinned = this.pinnedMessageId() === messageId;
    this.deleteCandidate.set(null);
    this.deletedMessageIds.add(messageId);
    if (removed) {
      this.chatMessages.update(messages => messages.filter(message => message.id !== messageId));
      if (wasPinned && this.selectedChat().id === chatId) {
        this.applyPinnedMessageId(chatId, null);
      }
    }
    this.messageService.deleteMessage({messageId}).subscribe({
      next: () => {
        if (this.selectedChat().id === chatId) {
          this.getAllChats();
        }
      },
      error: (error: any) => {
        if (error?.status === 404) {
          return;
        }
        this.deletedMessageIds.delete(messageId);
        if (removed && this.selectedChat().id === chatId) {
          this.chatMessages.update(messages => {
            if (messages.some(message => message.id === messageId)) {
              return messages;
            }
            const restored = [...messages];
            restored.splice(Math.min(index, restored.length), 0, removed);
            return restored;
          });
          if (wasPinned) {
            this.applyPinnedMessageId(chatId, messageId);
          }
        }
        this.toast.error('Could not delete message. Try again.');
      }
    });
  }

  private shouldOpenMenuAbove(event: MouseEvent, message: MessageResponse): boolean {
    const bubble = (event.currentTarget as HTMLElement | null)?.closest('.message-bubble');
    const viewport = this.scrollableDiv?.nativeElement;
    if (!bubble || !viewport) {
      return false;
    }
    const bubbleRect = bubble.getBoundingClientRect();
    const viewportRect = viewport.getBoundingClientRect();
    // With one, two or three items. They are 44px high on phones.
    const [pinOnly, withDelete, withEdit] = this.phone.isPhone() ? [58, 111, 164] : [52, 100, 148];
    const menuHeight = !this.isSelfMessage(message)
      ? pinOnly
      : (message.type === 'TEXT' ? withEdit : withDelete);
    const spaceBelow = viewportRect.bottom - bubbleRect.bottom;
    const spaceAbove = bubbleRect.top - viewportRect.top;
    return spaceBelow < menuHeight + 6 && spaceAbove > spaceBelow;
  }

  isTyping(chatId: string | undefined): boolean {
    return !!chatId && this.typingChats().has(chatId);
  }

  protected readonly imageDataUrl = imageDataUrl;

  protected uploadMedia(target: EventTarget | null) {
    const file = this.extractFileFromTarget(target);
    if (file) {
      // Without this, picking the same file again would not fire a change event.
      (target as HTMLInputElement).value = '';
      const chatId = this.selectedChat().id;
      if (!chatId) {
        return;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        this.toast.error(IMAGE_TOO_LARGE_MESSAGE);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (reader.result) {
          const mediaLines = reader.result.toString().split(',')[1] ?? '';
          if (!isSupportedImage(mediaLines)) {
            this.toast.error(UNSUPPORTED_IMAGE_MESSAGE);
            return;
          }
          this.messageService.uploadMessage({
            chatId,
            body: {
              file: file
            }
          }).subscribe({
            next: (res) => {
              this.updateChatPreview(chatId, 'Attachment', false);
              if (this.selectedChat().id !== chatId) {
                return;
              }
              const message: MessageResponse = {
                id: res?.id,
                senderId: this.getSenderId(),
                recipientId: this.getRecipientId(),
                content: 'Attachment',
                type: "IMAGE",
                state: "SENT",
                media: mediaLines,
                createdAt: new Date().toString()
              };
              this.appendMessage(message);
            },
            error: (error) => {
              this.toast.error(error?.status === 400 ? UNSUPPORTED_IMAGE_MESSAGE : IMAGE_SEND_FAILED_MESSAGE);
            }
          })
        }
      }
      reader.onerror = () => this.toast.error(IMAGE_SEND_FAILED_MESSAGE);
      reader.readAsDataURL(file);
    }
  }

  protected formatRecordingTimer(ms: number): string {
    return formatRecordingTimerUtil(ms);
  }

  protected localAudioUrl(message: MessageResponse): string | null {
    return this.localAudioUrls.get(message) ?? null;
  }

  private revokeLocalAudioUrls(): void {
    this.localAudioObjectUrls.forEach(url => URL.revokeObjectURL(url));
    this.localAudioObjectUrls.clear();
    this.localAudioUrls = new WeakMap<object, string>();
  }

  protected async startRecording(): Promise<void> {
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.toast.error('Voice messages are not supported in this browser');
      return;
    }
    const mimeType = selectRecorderMimeType(MediaRecorder.isTypeSupported.bind(MediaRecorder));
    if (!mimeType) {
      this.toast.error('Voice messages are not supported in this browser');
      return;
    }
    let stream: MediaStream;
    const generation = ++this.recordGeneration;
    try {
      stream = await navigator.mediaDevices.getUserMedia({audio: {channelCount: 1}});
    } catch {
      this.toast.error('Microphone access is required to record voice messages');
      return;
    }
    if (generation !== this.recordGeneration) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    this.recordedChunks = [];
    this.recorderMimeType = mimeType;
    this.accumulatedMs = 0;
    this.recordedBlob = null;
    this.sendOnStop = false;
    this.capturedChatId = this.selectedChat().id as string;
    this.mediaStream = stream;
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, {mimeType, audioBitsPerSecond: 64000});
    } catch {
      stream.getTracks().forEach(track => track.stop());
      this.mediaStream = null;
      this.toast.error('Voice messages are not supported in this browser');
      return;
    }
    this.mediaRecorder = recorder;
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        this.recordedChunks.push(event.data);
      }
    };
    recorder.onstop = () => this.handleRecorderStop(recorder);
    try {
      recorder.start(RECORDING_TICK_MS);
    } catch {
      stream.getTracks().forEach(track => track.stop());
      this.mediaStream = null;
      this.mediaRecorder = null;
      this.toast.error('Voice messages are not supported in this browser');
      return;
    }
    this.segmentStartedAt = Date.now();
    this.recordingState.set('recording');
    this.recordingElapsedMs.set(0);
    this.showEmojis.set(false);
    this.startRecordingTimer();
  }

  protected togglePauseResume(): void {
    const state = this.recordingState();
    if (state === 'recording') {
      this.accumulatedMs += Date.now() - this.segmentStartedAt;
      this.recordingElapsedMs.set(this.accumulatedMs);
      try {
        this.mediaRecorder?.pause();
      } catch {
        // The recorder may already be inactive.
      }
      this.recordingState.set('paused');
    } else if (state === 'paused') {
      this.segmentStartedAt = Date.now();
      try {
        this.mediaRecorder?.resume();
      } catch {
        // The recorder may already be inactive.
      }
      this.recordingState.set('recording');
    }
  }

  protected stopAndSend(): void {
    if (this.recordingState() === 'idle') {
      return;
    }
    const recorder = this.mediaRecorder;
    if (this.recordingState() === 'limit' && this.recordedBlob && (!recorder || recorder.state === 'inactive')) {
      const blob = this.recordedBlob;
      const chatId = this.capturedChatId;
      this.recordedBlob = null;
      this.recordingState.set('idle');
      this.recordingElapsedMs.set(0);
      this.accumulatedMs = 0;
      this.uploadRecordedVoice(blob, chatId);
      return;
    }
    this.sendOnStop = true;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        this.sendOnStop = false;
      }
    } else if (this.recordedBlob) {
      const blob = this.recordedBlob;
      const chatId = this.capturedChatId;
      this.recordedBlob = null;
      this.recordingState.set('idle');
      this.recordingElapsedMs.set(0);
      this.accumulatedMs = 0;
      this.uploadRecordedVoice(blob, chatId);
    }
  }

  protected cancelRecording(): void {
    this.recordGeneration++;
    this.sendOnStop = false;
    this.recordedBlob = null;
    this.recordingState.set('idle');
    this.recordingElapsedMs.set(0);
    this.accumulatedMs = 0;
    this.segmentStartedAt = 0;
    const recorder = this.mediaRecorder;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
        return;
      } catch {
        // Fall through to immediate cleanup.
      }
    }
    this.cleanupRecording();
  }

  private startRecordingTimer(): void {
    this.clearRecordingTimer();
    this.recordingInterval = setInterval(() => {
      if (this.recordingState() !== 'recording') {
        return;
      }
      const elapsed = this.accumulatedMs + (Date.now() - this.segmentStartedAt);
      this.recordingElapsedMs.set(elapsed);
      if (elapsed >= RECORDING_LIMIT_MS) {
        this.accumulatedMs = elapsed;
        this.recordingElapsedMs.set(elapsed);
        this.recordingState.set('limit');
        this.sendOnStop = false;
        try {
          this.mediaRecorder?.stop();
        } catch {
          // The recorder may already have stopped.
        }
        this.toast.error('Maximum length reached — recording stopped');
      }
    }, RECORDING_TICK_MS);
  }

  private clearRecordingTimer(): void {
    if (this.recordingInterval !== null) {
      clearInterval(this.recordingInterval);
      this.recordingInterval = null;
    }
  }

  private cleanupRecording(): void {
    this.clearRecordingTimer();
    this.mediaRecorder = null;
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach(track => track.stop());
      this.mediaStream = null;
    }
    this.recordedChunks = [];
  }

  private handleRecorderStop(recorder: MediaRecorder): void {
    if (this.mediaRecorder !== recorder) {
      return;
    }
    const blob = new Blob(this.recordedChunks, {type: this.recorderMimeType});
    const wasState = this.recordingState();
    const shouldSend = this.sendOnStop;
    const chatId = this.capturedChatId;
    this.cleanupRecording();
    if (shouldSend) {
      this.sendOnStop = false;
      this.recordedBlob = null;
      this.recordingState.set('idle');
      this.recordingElapsedMs.set(0);
      this.accumulatedMs = 0;
      this.uploadRecordedVoice(blob, chatId);
    } else if (wasState === 'limit') {
      this.recordedBlob = blob;
    } else {
      this.recordedBlob = null;
      this.recordingState.set('idle');
      this.recordingElapsedMs.set(0);
      this.accumulatedMs = 0;
    }
  }

  private uploadRecordedVoice(blob: Blob, chatId: string | undefined): void {
    if (!chatId) {
      this.toast.error('Could not send voice message. Try again.');
      return;
    }
    const file = new File([blob], 'voice-message.webm', {type: blob.type});
    this.messageService.uploadMessage({
      chatId,
      messageType: 'AUDIO',
      body: {file}
    }).subscribe({
      next: (res) => {
        if (this.selectedChat().id === chatId) {
          const message: MessageResponse = {
            id: res?.id,
            content: 'Voice message',
            type: 'AUDIO',
            state: 'SENT',
            senderId: this.getSenderId(),
            recipientId: this.getRecipientId(),
            createdAt: new Date().toString()
          };
          this.appendMessage(message);
          const url = URL.createObjectURL(blob);
          this.localAudioObjectUrls.add(url);
          this.localAudioUrls.set(message, url);
          this.selectedChat.update((chat) => {
            return {...chat, lastMessage: 'Voice message', lastMessageTime: new Date().toString()};
          });
        }
        this.updateChatPreview(chatId, 'Voice message', false);
      },
      error: () => {
        this.toast.error('Could not send voice message. Try again.');
      }
    });
  }

  protected onSelectEmoji(selectedEmoji: any) {
    const emoji: EmojiData = selectedEmoji.emoji;
    this.messageContent += emoji.native
    this.onMessageInput(this.messageContent);
  }

  protected onMessageInput(value: string) {
    const chatId = this.selectedChat().id;
    if (!chatId || !value.trim() || !this.socketClient?.connected) {
      return;
    }
    const now = Date.now();
    if (now - this.lastTypingSentAt < TYPING_SEND_INTERVAL_MS) {
      return;
    }
    this.lastTypingSentAt = now;
    this.socketClient.send('/app/typing', {}, JSON.stringify({chatId}));
  }

  protected keyDown(keyboardEvent: KeyboardEvent) {
    if (this.recordingState() !== 'idle') {
      return;
    }
    if (keyboardEvent.key === 'Enter') {
      this.sendMessage()
    }
  }

  protected onClick() {
    this.setMessagesToSeen()
  }

  protected sendMessage() {
    if (this.recordingState() !== 'idle') {
      return;
    }
    if (this.messageContent) {
      const messageRequest: MessageRequest = {
        chatId: this.selectedChat().id,
        senderId: this.getSenderId(),
        recipientId: this.getRecipientId(),
        content: this.messageContent,
        messageType: "TEXT"
      }
      const sentContent = this.messageContent;
      const chatId = messageRequest.chatId as string;
      this.messageService.saveMessage({
        body: messageRequest
      }).subscribe({
        next: (res) => {
          if (this.selectedChat().id !== chatId) {
            // The user went back to the list, or to another chat, before the response.
            this.updateChatPreview(chatId, sentContent, false);
            if (this.messageContent === sentContent) {
              this.messageContent = '';
            }
            return;
          }
          const message: MessageResponse = {
            id: res?.id,
            senderId: this.getSenderId(),
            recipientId: this.getRecipientId(),
            content: sentContent,
            type: "TEXT",
            state: "SENT",
            createdAt: new Date().toString()
          }
          this.selectedChat.update((chat) => {
            return {...chat, lastMessage: this.messageContent, lastMessageTime: new Date().toString()};
          });
          this.updateChatPreview(this.selectedChat().id as string, this.messageContent, false);
          this.appendMessage(message);
          this.messageContent = '';
          this.showEmojis.set(false);
        }
      })
    }
  }

  private getSenderId(): string {
    if (this.selectedChat().senderId === this.keycloakService.userId) {
      return this.selectedChat().senderId as string;
    }
    return this.selectedChat().recipientId as string;
  }

  private getRecipientId(): string {
    if (this.selectedChat().senderId === this.keycloakService.userId) {
      return this.selectedChat().recipientId as string;
    }
    return this.selectedChat().senderId as string;
  }

  private async initWebSocket(reconnecting = false): Promise<void> {
    const userId = this.keycloakService.keycloak.tokenParsed?.sub;
    if (!userId) {
      return;
    }
    // The backend checks the token only on CONNECT, so an open connection outlives
    // it, but every new connection needs a current one.
    let token: string;
    try {
      token = await this.keycloakService.getValidToken();
    } catch {
      this.retryWebSocket();
      return;
    }
    if (this.destroyed) {
      return;
    }
    const client: any = Stomp.over(new SockJS(`${config.apiUrl}/ws`));
    // stompjs logs every frame by default, including the token and message contents.
    client.debug = null;
    this.socketClient = client;
    client.connect(
      {'Authorization': `Bearer ${token}`},
      () => {
        client.subscribe(`/user/${userId}/chat`, (message: any) => {
          this.handleNotification(JSON.parse(message.body));
        });
        if (reconnecting) {
          this.reloadAfterReconnect();
        }
      },
      () => {
        // Called for an ERROR frame and again when the socket closes.
        if (this.socketClient === client) {
          this.socketClient = null;
          this.retryWebSocket();
        }
      }
    );
  }

  private retryWebSocket(): void {
    if (!this.destroyed) {
      this.socketRetryTimer = setTimeout(() => this.initWebSocket(true), SOCKET_RETRY_MS);
    }
  }

  /** Notifications sent while disconnected are lost, so fetch what they would have changed. */
  private reloadAfterReconnect(): void {
    this.getAllChats();
    const chatId = this.selectedChat().id;
    if (chatId) {
      this.getAllChatMessages(chatId);
    }
  }

  private handleNotification(notification: Notification) {
    if (!notification) return;
    if (notification.type === 'TYPING') {
      if (notification.chatId) this.markTyping(notification.chatId);
      return;
    }
    if (notification.type === 'DELETED') {
      this.handleDeletedNotification(notification);
      return;
    }
    if (notification.type === 'EDIT') {
      this.handleEditedNotification(notification);
      return;
    }
    if (notification.type === 'PIN' || notification.type === 'UNPIN') {
      this.handlePinNotification(notification);
      return;
    }
    if ((notification.type === 'MESSAGE' || notification.type === 'IMAGE' || notification.type === 'AUDIO') && notification.chatId) {
      this.clearTyping(notification.chatId);
    }
    if (this.selectedChat() && this.selectedChat().id === notification.chatId) {
      switch (notification.type) {
        case 'MESSAGE':
        case 'IMAGE':
        case 'AUDIO':
          const message: MessageResponse = {
            id: notification.messageId,
            senderId: notification.senderId,
            recipientId: notification.recipientId,
            content: notification.content,
            type: notification.messageType,
            media: notification.media,
            createdAt: new Date().toString()
          };
          const lastMessage = this.previewTextFor(notification);
          this.selectedChat.update(chat => ({...chat, lastMessage, lastMessageTime: new Date().toString()}));
          this.updateChatPreview(notification.chatId as string, lastMessage, false);
          this.appendMessage(message);
          break;
        case 'SEEN':
          this.chatMessages.update(messages =>
            messages.map(message => ({...message, state: 'SEEN'}))
          );
          break;

      }
    } else {
      // DELETED is handled (and returns) above, so it can never reach this branch and create a phantom chat.
      if (notification.type !== 'SEEN') {
        const lastMessage = this.previewTextFor(notification);
        const exists = this.chats().some(chat => chat.id === notification.chatId);
        if (exists) {
          this.updateChatPreview(notification.chatId as string, lastMessage, true);
        } else if (notification.type === 'MESSAGE' || notification.type === 'AUDIO') {
          const newChat: ChatResponse = {
            id: notification.chatId,
            senderId: notification.senderId,
            recipientId: notification.recipientId,
            lastMessage: this.previewTextFor(notification),
            name: notification.chatName,
            unreadCount: 1,
            lastMessageTime: new Date().toString()
          };
          this.chats.update((chats) => [newChat, ...chats]);
        }
      }
    }
  }

  private handleEditedNotification(notification: Notification): void {
    const messageId = notification.messageId;
    if (this.selectedChat()?.id === notification.chatId && messageId != null) {
      const index = this.chatMessages().findIndex(message => message.id === messageId);
      if (index < 0) {
        // Not loaded yet. A running request may have read it before the edit.
        this.getAllChatMessages(notification.chatId as string);
        return;
      }
      const wasLast = index === this.chatMessages().length - 1;
      if (this.editingMessageId() === messageId) {
        this.cancelEdit(true);
      }
      this.chatMessages.update(messages => messages.map(message =>
        message.id === messageId
          ? {...message, content: notification.content ?? message.content, editedAt: notification.editedAt}
          : message
      ));
      if (wasLast && notification.content != null) {
        this.selectedChat.update(chat => ({...chat, lastMessage: notification.content, lastMessageTime: new Date().toString()}));
        this.updateChatPreview(notification.chatId as string, notification.content, false);
      }
    } else {
      this.getAllChats();
    }
  }

  private handlePinNotification(notification: Notification): void {
    const pinnedId = notification.type === 'PIN'
      ? (notification.pinnedMessageId ?? notification.messageId ?? null)
      : (notification.pinnedMessageId ?? null);
    this.applyPinnedMessageId(notification.chatId, pinnedId);
  }

  private handleDeletedNotification(notification: Notification): void {
    const messageId = notification.messageId;
    if (messageId != null) {
      this.deletedMessageIds.add(messageId);
    }
    if (this.openMenuMessageId() != null && this.openMenuMessageId() === messageId) {
      this.closeMessageMenu();
    }
    if (this.deleteCandidate()?.id != null && this.deleteCandidate()?.id === messageId) {
      this.cancelDelete();
    }
    if (this.editingMessageId() != null && this.editingMessageId() === messageId) {
      this.cancelEdit(true);
    }
    if (this.selectedChat()?.id === notification.chatId && messageId != null) {
      if (this.pinnedMessageId() === messageId) {
        this.applyPinnedMessageId(notification.chatId, null);
      }
      const existed = this.chatMessages().some(message => message.id === messageId);
      if (!existed) {
        return;
      }
      this.chatMessages.update(messages => messages.filter(message => message.id !== messageId));
      this.getAllChats();
    } else {
      this.getAllChats();
    }
  }

  private previewTextFor(notification: Notification): string | undefined {
    if (notification.type === 'IMAGE') {
      return 'Attachment';
    }
    if (notification.type === 'AUDIO') {
      return 'Voice message';
    }
    return notification.content;
  }

  private markTyping(chatId: string) {
    this.typingChats.update(chats => chats.has(chatId) ? chats : new Set(chats).add(chatId));
    const timer = this.typingTimers.get(chatId);
    if (timer) clearTimeout(timer);
    this.typingTimers.set(chatId, setTimeout(() => this.clearTyping(chatId), TYPING_EXPIRY_MS));
  }

  private clearTyping(chatId: string) {
    const timer = this.typingTimers.get(chatId);
    if (timer) {
      clearTimeout(timer);
      this.typingTimers.delete(chatId);
    }
    this.typingChats.update(chats => {
      if (!chats.has(chatId)) return chats;
      const next = new Set(chats);
      next.delete(chatId);
      return next;
    });
  }

  private updateChatPreview(chatId: string, lastMessage: string | undefined, incrementUnread: boolean): void {
    this.chats.update(chats => chats.map(chat =>
      chat.id === chatId
        ? {
          ...chat,
          lastMessage,
          lastMessageTime: new Date().toString(),
          unreadCount: incrementUnread ? (chat.unreadCount ?? 0) + 1 : chat.unreadCount
        }
        : chat
    ));
  }

  private extractFileFromTarget(target: EventTarget | null): File | null {
    const htmlInputTarget = target as HTMLInputElement;
    if (target === null || htmlInputTarget.files === null) {
      return null;
    }
    return htmlInputTarget.files[0];
  }

  private scrollBottom() {
    if (Date.now() < this.suppressScrollUntil) {
      return;
    }
    this.stickToBottom?.scrollToBottom();
  }
}
