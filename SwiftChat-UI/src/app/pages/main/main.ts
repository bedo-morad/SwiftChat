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
import {ChatStore} from '../../chat/chat-store';
import {TypingTracker} from '../../chat/typing-tracker';
import {PhoneNavigation} from './phone-navigation';
import {ToastService} from '../../utils/toast/toast-service';
import {VoiceBubble} from './voice-bubble/voice-bubble';
import {ImageViewer, ViewerImage} from './image-viewer/image-viewer';
import {StickToBottom} from './stick-to-bottom';
import {imageDataUrl, imageTimeLabel} from '../../utils/image-attachment';
import {
  formatRecordingTimer as formatRecordingTimerUtil,
  selectRecorderMimeType
} from '../../utils/voice-recorder';

// Names of the phone screens that can cover the chat list, see openScreens.
const CONTACTS_SCREEN = 'contacts';
const CHAT_SCREEN = 'chat:';
const DIALOG_SCREEN = 'dialog';
const RECORDING_LIMIT_MS = 30 * 60 * 1000;
const RECORDING_TICK_MS = 250;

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
  providers: [PhoneNavigation, ChatSocket, ChatStore, TypingTracker],
})
export class Main implements OnInit, OnDestroy {

  protected readonly store = inject(ChatStore);
  protected readonly typing = inject(TypingTracker);
  protected readonly phone = inject(PhoneNavigation);
  private readonly injector = inject(Injector);
  private readonly keycloakService = inject(KeycloakService);
  private readonly toast = inject(ToastService);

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
  recordingState = signal<'idle' | 'recording' | 'paused' | 'limit'>('idle');
  recordingElapsedMs = signal(0);
  readonly recordingBars: number[] = Array.from({length: 36}, (_, i) => 8 + ((i * 5 + 3) % 13));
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
    this.recordGeneration++;
    this.cancelRecording();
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
    this.cancelRecording();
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
    this.cancelRecording();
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

  protected formatRecordingTimer(ms: number): string {
    return formatRecordingTimerUtil(ms);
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
    this.recordedFor = this.store.openChat();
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
      const chat = this.recordedFor;
      this.recordedBlob = null;
      this.recordingState.set('idle');
      this.recordingElapsedMs.set(0);
      this.accumulatedMs = 0;
      this.sendRecording(chat, blob);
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
      const chat = this.recordedFor;
      this.recordedBlob = null;
      this.recordingState.set('idle');
      this.recordingElapsedMs.set(0);
      this.accumulatedMs = 0;
      this.sendRecording(chat, blob);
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
    const chat = this.recordedFor;
    this.cleanupRecording();
    if (shouldSend) {
      this.sendOnStop = false;
      this.recordedBlob = null;
      this.recordingState.set('idle');
      this.recordingElapsedMs.set(0);
      this.accumulatedMs = 0;
      this.sendRecording(chat, blob);
    } else if (wasState === 'limit') {
      this.recordedBlob = blob;
    } else {
      this.recordedBlob = null;
      this.recordingState.set('idle');
      this.recordingElapsedMs.set(0);
      this.accumulatedMs = 0;
    }
  }

  private sendRecording(chat: ChatResponse | undefined, audio: Blob): void {
    if (chat) {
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
    if (this.recordingState() !== 'idle') {
      return;
    }
    if (keyboardEvent.key === 'Enter') {
      this.sendMessage()
    }
  }

  protected onClick() {
    this.store.markSeen();
  }

  protected async sendMessage(): Promise<void> {
    const content = this.messageContent;
    if (this.recordingState() !== 'idle' || !content) {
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
