import {afterRenderEffect, Component, computed, ElementRef, inject, linkedSignal, OnDestroy, output, signal, untracked, viewChild} from '@angular/core';
import {ChatStore} from '../../../chat/chat-store/chat-store';
import {messageKey, ShownMessage} from '../../../chat/chat-store/shown-message';
import {TypingTracker} from '../../../chat/typing-tracker';
import {MessageResponse} from '../../../services/models/message-response';
import {KeycloakService} from '../../../utils/keycloak/keycloak-service';
import {PhoneNavigation} from '../phone-navigation';
import {ImageViewer, ViewerImage} from './image-viewer/image-viewer';
import {MessageBubble} from './message-bubble/message-bubble';
import {ImageSize} from './message-bubble/message-image/message-image';
import {messageMenuHeight} from './message-bubble/message-menu/message-menu';
import {StickToBottom} from './stick-to-bottom';
import {TypingBubble} from './typing-bubble/typing-bubble';

/** How long a jump to a message highlights it, and keeps new messages from scrolling it away. */
const JUMP_MS = 1500;

/** The messages of the open chat. It scrolls them, and knows which menu, editor or image is open. */
@Component({
  selector: 'app-message-list',
  imports: [ImageViewer, MessageBubble, StickToBottom, TypingBubble],
  templateUrl: './message-list.html',
  styleUrl: './message-list.scss',
})
export class MessageList implements OnDestroy {
  protected readonly store = inject(ChatStore);
  private readonly typing = inject(TypingTracker);
  private readonly phone = inject(PhoneNavigation);
  private readonly keycloakService = inject(KeycloakService);

  /** The user wants to delete the message with this id, and has not been asked yet. */
  readonly deleteChosen = output<number>();

  private readonly stream = viewChild.required<ElementRef<HTMLElement>>('stream');
  private readonly stickToBottom = viewChild.required(StickToBottom);

  /** Closes once its message leaves the conversation. */
  private readonly openMenuId = linkedSignal<MessageResponse[], number | null>({
    source: this.store.messages,
    computation: (messages, previous) => messages.find(message => message.id === previous?.value)?.id ?? null
  });
  private readonly menuPosition = signal<'above' | 'below'>('below');
  /** Closes like the menu, and also when the text changes: it was saved, or edited elsewhere. */
  private readonly editedMessage = linkedSignal<MessageResponse[], MessageResponse | null>({
    source: this.store.messages,
    computation: (messages, previous) => {
      const edited = previous?.value;
      return messages.find(message => message.id === edited?.id && message.content === edited?.content) ?? null;
    }
  });
  protected readonly isSavingEdit = computed(() => {
    const pendingId = this.store.pendingEditId();
    return pendingId != null && pendingId === this.editedMessage()?.id;
  });

  protected readonly highlightedId = signal<number | null>(null);
  private highlightTimer: ReturnType<typeof setTimeout> | undefined;
  /** New messages do not scroll the conversation before this time. Another chat starts afresh. */
  private readonly stayUntil = linkedSignal({source: this.store.openChatId, computation: () => 0});
  /** What was on screen when it last looked for new messages. */
  private shown: {chatId?: string; keys: ReadonlySet<string | number | undefined>} = {keys: new Set()};

  protected readonly messageKey = messageKey;
  protected readonly isTyping = computed(() => this.typing.chatIds().has(this.store.openChatId()!));

  protected readonly openImageId = signal<number | null>(null);
  readonly isViewerOpen = computed(() => this.openImageId() !== null);
  /**
   * By message id, once the image has loaded. Ids are unique across chats, and a kept <img> does
   * not load again, so these survive chat switches.
   */
  private readonly imageSizes = signal<ReadonlyMap<number, ImageSize>>(new Map());
  private readonly contactName = computed(() => this.store.openChat()?.name);
  protected readonly viewerImages = computed<ViewerImage[]>(() => {
    const sizes = this.imageSizes();
    return this.store.messages().flatMap(message => {
      const size = sizes.get(message.id!);
      return size && message.media
        ? [{id: message.id!, media: message.media, ...size, sender: this.senderName(message), sentAt: message.createdAt}]
        : [];
    });
  });

  constructor() {
    afterRenderEffect(() => {
      const chatId = this.store.openChatId();
      const messages = this.store.messages();
      untracked(() => this.followNewMessages(chatId, messages));
    });
  }

  ngOnDestroy(): void {
    clearTimeout(this.highlightTimer);
  }

  /** Scrolls to a message and highlights it for a moment. */
  jumpTo(messageId: number): void {
    const message = this.stream().nativeElement.querySelector<HTMLElement>(`[data-message-id="${messageId}"]`);
    if (message) {
      this.stickToBottom().scrollToElement(message);
    }
    this.stayUntil.set(Date.now() + JUMP_MS);
    this.highlightedId.set(messageId);
    clearTimeout(this.highlightTimer);
    this.highlightTimer = setTimeout(() => this.highlightedId.set(null), JUMP_MS);
  }

  /** What Esc closes: the editor, or else the menu. */
  closeEditorOrMenu(): void {
    if (this.editedMessage()) {
      this.cancelEdit();
    } else {
      this.closeMenu();
    }
  }

  closeImageViewer(): void {
    const openedFrom = this.openImageId();
    if (openedFrom === null) {
      return;
    }
    this.openImageId.set(null);
    const stream = this.stream().nativeElement;
    // Once the modal is gone, return focus to the image that opened it, or to the
    // conversation if that message was deleted meanwhile.
    setTimeout(() => {
      const opener = stream.querySelector<HTMLElement>(`[data-message-id="${openedFrom}"] .message-image-button`);
      (opener ?? stream).focus({preventScroll: true});
    });
  }

  /** Call it when the user selects a chat or leaves this one. */
  closeAll(): void {
    this.editedMessage.set(null);
    this.closeMenu();
    this.highlightedId.set(null);
    this.openImageId.set(null);
  }

  protected isOwn(message: MessageResponse): boolean {
    return message.senderId === this.keycloakService.userId;
  }

  protected senderName(message: MessageResponse): string {
    return this.isOwn(message) ? 'You' : (this.contactName() ?? 'Unknown');
  }

  protected isPinned(message: MessageResponse): boolean {
    return message.id != null && this.store.pinnedMessage()?.id === message.id;
  }

  protected menuOf(message: MessageResponse): 'above' | 'below' | null {
    return message.id != null && this.openMenuId() === message.id ? this.menuPosition() : null;
  }

  protected toggleMenu(message: MessageResponse, bubble: DOMRect): void {
    if (this.menuOf(message)) {
      this.closeMenu();
    } else {
      this.menuPosition.set(this.fitsBelow(message, bubble) ? 'below' : 'above');
      this.openMenuId.set(message.id!);
    }
  }

  protected closeMenu(): void {
    this.openMenuId.set(null);
  }

  protected togglePin(message: MessageResponse): void {
    if (!this.store.pinPending()) {
      this.closeMenu();
      this.store.togglePin(message.id!);
    }
  }

  protected askToDelete(message: MessageResponse): void {
    this.closeMenu();
    this.deleteChosen.emit(message.id!);
  }

  protected isEditing(message: MessageResponse): boolean {
    return message.id != null && this.editedMessage()?.id === message.id;
  }

  protected startEdit(message: MessageResponse): void {
    if (this.store.pendingEditId() !== message.id) {
      this.closeMenu();
      this.editedMessage.set(message);
    }
  }

  protected cancelEdit(): void {
    if (!this.isSavingEdit()) {
      this.editedMessage.set(null);
    }
  }

  protected rememberImageSize(message: MessageResponse, size: ImageSize): void {
    this.imageSizes.update(sizes => new Map(sizes).set(message.id!, size));
  }

  /** Does nothing before the image has loaded. */
  protected openImage(message: MessageResponse): void {
    if (this.viewerImages().some(image => image.id === message.id)) {
      this.openImageId.set(message.id!);
    }
  }

  /** Scrolls to the end when another chat is opened or a message is added, but not when one goes or changes. */
  private followNewMessages(chatId: string | undefined, messages: ShownMessage[]): void {
    const {chatId: shownChatId, keys} = this.shown;
    this.shown = {chatId, keys: new Set(messages.map(messageKey))};
    const isNew = (message: ShownMessage) => !keys.has(messageKey(message));
    if (chatId === shownChatId && !messages.some(isNew)) {
      return;
    }
    const last = messages.at(-1);
    const isOwnNew = !!last && isNew(last) && this.isOwn(last);
    if (this.editedMessage() && !isOwnNew) {
      // The editor would leave the view. Only what the user sends meanwhile is worth that.
      this.stickToBottom().stopFollowing();
    } else if (Date.now() >= this.stayUntil()) {
      this.stickToBottom().scrollToBottom();
    }
  }

  /** Whether the menu opens below the bubble. When there is too little room on both sides, the larger one wins. */
  private fitsBelow(message: MessageResponse, bubble: DOMRect): boolean {
    const stream = this.stream().nativeElement.getBoundingClientRect();
    const menuHeight = messageMenuHeight(this.isOwn(message), message.type, this.phone.isPhone());
    const spaceBelow = stream.bottom - bubble.bottom;
    const spaceAbove = bubble.top - stream.top;
    return spaceBelow >= menuHeight + 6 || spaceBelow >= spaceAbove;
  }
}
