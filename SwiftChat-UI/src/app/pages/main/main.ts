import {afterNextRender, afterRenderEffect, Component, computed, ElementRef, inject, Injector, linkedSignal, OnDestroy, OnInit, signal, untracked, viewChild, ViewChild, WritableSignal} from '@angular/core';
import {ChatList} from '../chat-list/chat-list';
import {ChatResponse} from '../../services/models/chat-response';
import {KeycloakService} from '../../utils/keycloak/keycloak-service';
import {MessageResponse} from '../../services/models/message-response';
import {DatePipe} from '@angular/common';
import {PickerComponent} from '@ctrl/ngx-emoji-mart';
import {FormsModule} from '@angular/forms';
import {EmojiData} from '@ctrl/ngx-emoji-mart/ngx-emoji';
import {ChatSocket} from '../../chat/chat-socket';
import {ChatStore} from '../../chat/chat-store/chat-store';
import {TypingTracker} from '../../chat/typing-tracker';
import {PhoneNavigation} from './phone-navigation';
import {VoiceBubble} from './voice-bubble/voice-bubble';
import {ImageViewer, ViewerImage} from './image-viewer/image-viewer';
import {StickToBottom} from './stick-to-bottom';
import {imageDataUrl, imageTimeLabel} from '../../utils/image-attachment';
import {formatRecordingTimer} from '../../utils/format-recording-timer';
import {VoiceRecorder} from './composer/voice-recorder';

// Names of the phone screens that can cover the chat list, see openScreens.
const CONTACTS_SCREEN = 'contacts';
const CHAT_SCREEN = 'chat:';
const DIALOG_SCREEN = 'dialog';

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
  providers: [PhoneNavigation, ChatSocket, ChatStore, TypingTracker, VoiceRecorder],
})
export class Main implements OnInit, OnDestroy {

  protected readonly store = inject(ChatStore);
  protected readonly typing = inject(TypingTracker);
  protected readonly phone = inject(PhoneNavigation);
  protected readonly recorder = inject(VoiceRecorder);
  private readonly injector = inject(Injector);
  private readonly keycloakService = inject(KeycloakService);

  showEmojis = signal(false);
  menuAbove = signal(false);
  // These point at a message, and close once it leaves the conversation.
  private readonly openMenuMessageId = this.whileListed();
  protected readonly deleteCandidateId = this.whileListed();
  /** Also closes when the text changes: it was saved, or edited elsewhere. */
  private readonly editedMessage = linkedSignal<MessageResponse[], MessageResponse | null>({
    source: this.store.messages,
    computation: (messages, previous) => {
      const edited = previous?.value;
      return messages.find(message => message.id === edited?.id && message.content === edited?.content) ?? null;
    }
  });
  highlightedMessageId = signal<number | null>(null);
  openImageId = signal<number | null>(null);
  // Outcome of each attachment's <img> load, by message id. Ids are unique across
  // chats, and a kept <img> does not load again, so these survive chat switches.
  private imageSizes = signal<ReadonlyMap<number, {width: number; height: number}>>(new Map());
  protected failedImageIds = signal<ReadonlySet<number | undefined>>(new Set());
  private readonly contactName = computed(() => this.store.openChat()?.name);
  protected viewerImages = computed<ViewerImage[]>(() => {
    const sizes = this.imageSizes();
    return this.store.messages().flatMap(message => {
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
  readonly recordingBars: number[] = Array.from({length: 36}, (_, i) => 8 + ((i * 5 + 3) % 13));
  private recordedFor: ChatResponse | undefined;
  messageContent = ''
  @ViewChild('scrollableDiv') scrollableDiv!: ElementRef<HTMLDivElement>;
  @ViewChild(StickToBottom) private stickToBottom?: StickToBottom;
  @ViewChild('deleteCancelButton') deleteCancelButton?: ElementRef<HTMLButtonElement>;
  @ViewChild('editTextarea') editTextarea?: ElementRef<HTMLTextAreaElement>;
  private readonly chatList = viewChild.required(ChatList);
  private readonly chatHeading = viewChild<ElementRef<HTMLElement>>('chatHeading');
  private readonly openScreens = computed(() => [
    ...(this.chatList().searchNewContact() ? [CONTACTS_SCREEN] : []),
    ...(this.store.openChatId() ? [CHAT_SCREEN + this.store.openChatId()] : []),
    ...(this.openImageId() != null || this.deleteCandidateId() != null ? [DIALOG_SCREEN] : []),
  ]);

  constructor() {
    // Auto-scroll only when the conversation or its message list actually changes
    // (open/switch chat, new/removed message). Previously ngAfterViewChecked ran
    // scrollBottom() on every change detection, so merely opening the ⋯ menu
    // (a signal change) jumped the stream to the bottom. This effect tracks only
    // the open chat's id and messages, so menu open/close never re-triggers it.
    afterRenderEffect(() => {
      const chatId = this.store.openChatId() ?? '';
      const messages = this.store.messages();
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
      if (untracked(this.store.openChatId)) {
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
  }

  ngOnInit(): void {
    this.store.start();
  }

  protected logout() {
    this.keycloakService.logout();
  }

  protected userProfile() {
    this.keycloakService.accountManagement();
  }

  protected chatSelected(chatResponse: ChatResponse) {
    this.closeEditor();
    this.recorder.cancel();
    if (chatResponse.id !== this.store.openChatId()) {
      this.suppressScrollUntil = 0;
    }
    this.store.open(chatResponse);
    this.highlightedMessageId.set(null);
    this.closeMessageMenu();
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
    const chatId = this.store.openChatId();
    this.closeEditor();
    this.recorder.cancel();
    this.closeMessageMenu();
    this.cancelDelete();
    this.openImageId.set(null);
    this.showEmojis.set(false);
    this.highlightedMessageId.set(null);
    this.store.close();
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
    const chatId = this.store.openChatId();
    if (chatId && !screens.includes(CHAT_SCREEN + chatId)) {
      this.closeChat();
    }
  }

  isSelfMessage(message: MessageResponse): boolean {
    return message.senderId === this.keycloakService.userId;
  }

  private senderName(message: MessageResponse): string {
    return this.isSelfMessage(message) ? 'You' : (this.contactName() ?? 'Unknown');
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
    return message.id != null && this.store.pinnedMessage()?.id === message.id;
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
    const pinned = this.store.pinnedMessage();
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

  protected togglePinMessage(message: MessageResponse): void {
    if (!this.store.pinPending()) {
      this.closeMessageMenu();
      this.store.togglePin(message.id!);
    }
  }

  protected onEscape(): void {
    if (this.deleteCandidateId() != null) {
      this.cancelDelete();
    } else if (this.editedMessage()) {
      this.cancelEdit();
    } else {
      this.closeMessageMenu();
    }
  }

  isEditing(message: MessageResponse): boolean {
    return message.id != null && this.editedMessage()?.id === message.id;
  }

  protected startEdit(message: MessageResponse): void {
    if (this.store.pendingEditId() === message.id) {
      return;
    }
    this.closeMessageMenu();
    this.editDraft = message.content ?? '';
    this.editedMessage.set(message);
    setTimeout(() => {
      const textarea = this.editTextarea?.nativeElement;
      if (textarea) {
        textarea.focus({preventScroll: true});
        textarea.select();
      }
    }, 0);
  }

  protected isCurrentEditPending(): boolean {
    const pendingId = this.store.pendingEditId();
    return pendingId != null && pendingId === this.editedMessage()?.id;
  }

  protected cancelEdit(): void {
    if (!this.isCurrentEditPending()) {
      this.closeEditor();
    }
  }

  private closeEditor(): void {
    this.editedMessage.set(null);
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
    const message = this.editedMessage();
    if (!message || this.isCurrentEditPending() || !this.editDraft.trim()) {
      return;
    }
    if (this.editDraft === message.content) {
      this.closeEditor();
    } else {
      this.store.editMessage(message.id!, this.editDraft);
    }
  }

  protected openDeleteConfirm(message: MessageResponse): void {
    this.closeMessageMenu();
    this.deleteCandidateId.set(message.id!);
    setTimeout(() => this.deleteCancelButton?.nativeElement.focus({preventScroll: true}), 0);
  }

  protected cancelDelete(): void {
    this.deleteCandidateId.set(null);
  }

  protected confirmDelete(): void {
    const messageId = this.deleteCandidateId();
    if (messageId != null) {
      this.deleteCandidateId.set(null);
      this.store.deleteMessage(messageId);
    }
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

  protected readonly imageDataUrl = imageDataUrl;

  protected uploadMedia(target: EventTarget | null) {
    const file = this.extractFileFromTarget(target);
    if (file) {
      // Without this, picking the same file again would not fire a change event.
      (target as HTMLInputElement).value = '';
      this.store.sendImage(file);
    }
  }

  protected readonly formatRecordingTimer = formatRecordingTimer;

  protected async startRecording(): Promise<void> {
    this.recordedFor = this.store.openChat();
    if (await this.recorder.start()) {
      this.showEmojis.set(false);
    }
  }

  protected async sendRecording(): Promise<void> {
    const chat = this.recordedFor;
    const audio = await this.recorder.finish();
    if (chat && audio) {
      this.store.sendVoice(chat, audio);
    }
  }

  protected onSelectEmoji(selectedEmoji: any) {
    const emoji: EmojiData = selectedEmoji.emoji;
    this.messageContent += emoji.native
    this.onMessageInput(this.messageContent);
  }

  protected onMessageInput(value: string) {
    const chatId = this.store.openChatId();
    if (chatId && value.trim()) {
      this.typing.userTyped(chatId);
    }
  }

  protected keyDown(keyboardEvent: KeyboardEvent) {
    if (this.recorder.state() !== 'idle') {
      return;
    }
    if (keyboardEvent.key === 'Enter') {
      this.sendMessage()
    }
  }

  protected async sendMessage(): Promise<void> {
    const content = this.messageContent;
    if (this.recorder.state() !== 'idle' || !content) {
      return;
    }
    const chatId = this.store.openChatId();
    if (!await this.store.sendText(content)) {
      return;
    }
    if (this.store.openChatId() === chatId) {
      this.messageContent = '';
      this.showEmojis.set(false);
    } else if (this.messageContent === content) {
      // The user went back to the list, or to another chat, before the answer.
      this.messageContent = '';
    }
  }

  /** Holds the id of a message for as long as that message is in the conversation. */
  private whileListed(): WritableSignal<number | null> {
    return linkedSignal<MessageResponse[], number | null>({
      source: this.store.messages,
      computation: (messages, previous) => messages.find(message => message.id === previous?.value)?.id ?? null
    });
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
