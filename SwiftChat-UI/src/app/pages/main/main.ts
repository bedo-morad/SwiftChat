import {afterNextRender, afterRenderEffect, Component, computed, ElementRef, inject, Injector, linkedSignal, OnInit, untracked, viewChild, ViewChild} from '@angular/core';
import {ChatList} from '../chat-list/chat-list';
import {ChatResponse} from '../../services/models/chat-response';
import {KeycloakService} from '../../utils/keycloak/keycloak-service';
import {MessageResponse} from '../../services/models/message-response';
import {ChatSocket} from '../../chat/chat-socket';
import {ChatStore} from '../../chat/chat-store/chat-store';
import {TypingTracker} from '../../chat/typing-tracker';
import {PhoneNavigation} from './phone-navigation';
import {MessageList} from './message-list/message-list';
import {Composer} from './composer/composer';
import {Drafts} from './composer/drafts';

// Names of the phone screens that can cover the chat list, see openScreens.
const CONTACTS_SCREEN = 'contacts';
const CHAT_SCREEN = 'chat:';
const DIALOG_SCREEN = 'dialog';

@Component({
  selector: 'app-main',
  imports: [
    ChatList,
    Composer,
    MessageList
  ],
  templateUrl: './main.html',
  styleUrls: ['./main.scss', './message-actions.scss', './main-phone.scss'],
  providers: [PhoneNavigation, ChatSocket, ChatStore, TypingTracker, Drafts],
})
export class Main implements OnInit {

  protected readonly store = inject(ChatStore);
  protected readonly typing = inject(TypingTracker);
  protected readonly phone = inject(PhoneNavigation);
  private readonly injector = inject(Injector);
  private readonly keycloakService = inject(KeycloakService);

  /** The message that the user is asked about. The question closes once that leaves the conversation. */
  protected readonly deleteCandidateId = linkedSignal<MessageResponse[], number | null>({
    source: this.store.messages,
    computation: (messages, previous) => messages.find(message => message.id === previous?.value)?.id ?? null
  });
  @ViewChild('deleteCancelButton') deleteCancelButton?: ElementRef<HTMLButtonElement>;
  private readonly chatList = viewChild.required(ChatList);
  /** Not there while no chat is open. */
  private readonly messageList = viewChild(MessageList);
  private readonly chatHeading = viewChild<ElementRef<HTMLElement>>('chatHeading');
  private readonly openScreens = computed(() => [
    ...(this.chatList().searchNewContact() ? [CONTACTS_SCREEN] : []),
    ...(this.store.openChatId() ? [CHAT_SCREEN + this.store.openChatId()] : []),
    ...(this.messageList()?.isViewerOpen() || this.deleteCandidateId() != null ? [DIALOG_SCREEN] : []),
  ]);

  constructor() {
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
    this.messageList()?.closeAll();
    this.store.open(chatResponse);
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
    this.messageList()?.closeAll();
    this.cancelDelete();
    this.store.close();
    afterNextRender(() => this.chatList().focusChat(chatId), {injector: this.injector});
  }

  /** Follows the browser's Back on phones. Never opens a chat: that would mark it as seen. */
  private closeOtherScreens(screens: readonly string[]): void {
    if (!screens.includes(DIALOG_SCREEN)) {
      this.cancelDelete();
      this.messageList()?.closeImageViewer();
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
    const pinnedId = this.store.pinnedMessage()?.id;
    if (pinnedId != null) {
      this.messageList()?.jumpTo(pinnedId);
    }
  }

  protected onEscape(): void {
    if (this.deleteCandidateId() != null) {
      this.cancelDelete();
    } else {
      this.messageList()?.closeEditorOrMenu();
    }
  }

  protected openDeleteConfirm(messageId: number): void {
    this.deleteCandidateId.set(messageId);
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
}
