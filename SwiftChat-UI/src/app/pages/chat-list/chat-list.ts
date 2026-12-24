import {Component, computed, ElementRef, inject, input, InputSignal, output, signal} from '@angular/core';
import {ChatResponse} from '../../services/models/chat-response';
import {DatePipe} from '@angular/common';
import {UserResponse} from '../../services/models/user-response';
import {UserService} from '../../services/services/user.service';
import {ChatService} from '../../services/services/chat.service';
import {KeycloakService} from '../../utils/keycloak/keycloak-service';

type ChatFilter = 'all' | 'unread' | 'favorites';

@Component({
  selector: 'app-chat-list',
  imports: [
    DatePipe
  ],
  templateUrl: './chat-list.html',
  styleUrl: './chat-list.scss',
})
export class ChatList {
  chats: InputSignal<ChatResponse[]> = input<ChatResponse[]>([]);
  selectedChatId = input<string>();
  typingChats = input<Set<string>>(new Set<string>());
  /** Shows the whole last message, cut by the stylesheet only where the row ends. */
  fullPreviews = input(false);
  searchNewContact = signal(false);
  contacts = signal<Array<UserResponse>>([]);
  activeFilter = signal<ChatFilter>('all');
  private unreadChats = computed(() => this.chats().filter(chat => (chat.unreadCount ?? 0) > 0));
  private favoriteChats = computed(() => this.chats().filter(chat => !!chat.favoritedAt));
  unreadChatCount = computed(() => this.unreadChats().length);
  visibleChats = computed(() => {
    switch (this.activeFilter()) {
      case 'unread':
        return this.unreadChats();
      case 'favorites':
        return this.favoriteChats();
      default:
        return this.chats();
    }
  });
  emptyState = computed<{ title: string; hint?: string }>(() => {
    switch (this.activeFilter()) {
      case 'favorites':
        return { title: 'No favorite conversations', hint: 'Star a conversation to keep it here.' };
      case 'unread':
        return { title: 'No unread conversations' };
      default:
        return { title: 'No conversations yet', hint: 'Start one with the button above.' };
    }
  });
  chatSelected = output<ChatResponse>();
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor(
    private userService: UserService,
    private chatService: ChatService,
    private keycloakService:KeycloakService
  ) {

  }

  protected searchContact() {
    this.userService.getAllUsersExceptSelf()
    .subscribe({
      next: (users) => {
        this.contacts.set(users);
        this.searchNewContact.set(true);
      }
    })
  }

  /** Focuses a chat's row, or the header button when there is no such row to focus. */
  focusChat(chatId: string | undefined): void {
    const rows = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('[data-chat-id]'));
    const target = rows.find(row => row.dataset['chatId'] === chatId)
      ?? this.host.nativeElement.querySelector<HTMLElement>('.list-header button');
    target?.focus();
  }

  protected chatClicked(chat: ChatResponse) {
    this.chatSelected.emit(chat);
  }

  protected isTyping(chatId: string | undefined): boolean {
    return !!chatId && this.typingChats().has(chatId);
  }

  protected wrapMessage(lastMessage: string | undefined):string {
    if (!lastMessage) {
      return '';
    }
    if (this.fullPreviews() || lastMessage.length <= 20) {
      return lastMessage;
    }
    return lastMessage.substring(0, 17) + '...';
  }

  protected selectContact(contact: UserResponse) {
    const contacts = this.contacts();
    this.chatService.createChat({
      "recipientId": contact.id as string
    }).subscribe({
      next: (res) => {
        if (!this.searchNewContact() || this.contacts() !== contacts) {
          // The contact list was closed, and maybe opened again, before the response.
          return;
        }
        const chat : ChatResponse = {
          id: res.response,
          name: contact.firstName + ' ' + contact.lastName,
          recipientOnline: contact.online,
          lastMessageTime: contact.lastSeen,
          senderId: this.keycloakService.userId,
          recipientId: contact.id
        }
        this.activeFilter.set('all');
        this.searchNewContact.set(false);
        this.chatSelected.emit(chat);
      }
    })
  }
}
