import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { ChatList } from './chat-list';
import { ChatResponse } from '../../services/models/chat-response';
import { ChatService } from '../../services/services/chat.service';
import { UserService } from '../../services/services/user.service';
import { UserResponse } from '../../services/models/user-response';
import { KeycloakService } from '../../utils/keycloak/keycloak-service';

function chat(overrides: Partial<ChatResponse>): ChatResponse {
  return {
    id: 'chat-id',
    name: 'Conversation',
    lastMessage: 'Hello',
    lastMessageTime: new Date('2026-01-01T10:00:00Z').toString(),
    ...overrides,
  };
}

const UNREAD_ONE = chat({ id: 'chat-1', name: 'Ada Lovelace', unreadCount: 2 });
const READ_ONE = chat({ id: 'chat-2', name: 'Grace Hopper', unreadCount: 0 });
const UNREAD_TWO = chat({ id: 'chat-3', name: 'Alan Turing', unreadCount: 1 });
const CONTACT: UserResponse = {
  id: 'user-3',
  firstName: 'Katherine',
  lastName: 'Johnson',
  online: true,
  lastSeen: new Date('2026-01-01T10:00:00Z').toString(),
};

describe('ChatList', () => {
  let fixture: ComponentFixture<ChatList>;
  let root: HTMLElement;

  const userService = {
    getAllUsersExceptSelf: () => of([CONTACT]),
  };
  const chatService = {
    createChat: vi.fn(() => of({ response: 'created-chat' })),
  };
  const keycloakService = {
    userId: 'current-user',
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ChatList],
      providers: [
        { provide: UserService, useValue: userService },
        { provide: ChatService, useValue: chatService },
        { provide: KeycloakService, useValue: keycloakService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ChatList);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  function setChats(chats: ChatResponse[]): void {
    fixture.componentRef.setInput('chats', chats);
    fixture.detectChanges();
  }

  function filterRow(): HTMLElement | null {
    return root.querySelector<HTMLElement>('.filter-row');
  }

  function filterChip(label: string): HTMLButtonElement {
    const chip = Array.from(root.querySelectorAll<HTMLButtonElement>('.filter-chip'))
      .find(candidate => normalize(candidate.textContent).startsWith(label));
    if (!chip) {
      throw new Error(`Filter chip "${label}" not found`);
    }
    return chip;
  }

  function filterChips(): HTMLButtonElement[] {
    return Array.from(root.querySelectorAll<HTMLButtonElement>('.filter-chip'));
  }

  function normalize(value: string | null | undefined): string {
    return (value ?? '').replace(/\s+/g, ' ').trim();
  }

  function renderedNames(): string[] {
    return Array.from(root.querySelectorAll<HTMLElement>('.conversation-rows .row-name'))
      .map(row => normalize(row.textContent));
  }

  function click(element: HTMLElement): void {
    element.click();
    fixture.detectChanges();
  }

  it('shows the All filter as active by default', () => {
    setChats([UNREAD_ONE, READ_ONE]);

    const all = filterChip('All');
    const unread = filterChip('Unread');

    expect(filterRow()).not.toBeNull();
    expect(all.getAttribute('aria-pressed')).toBe('true');
    expect(all.classList.contains('is-active')).toBe(true);
    expect(unread.getAttribute('aria-pressed')).toBe('false');
    expect(unread.classList.contains('is-active')).toBe(false);
  });

  it('filters favorited conversations in the All order', () => {
    const favorite = chat({ id: 'chat-6', name: 'Marie Curie', favoritedAt: '2026-01-01T10:00:00Z' });
    setChats([UNREAD_ONE, favorite, READ_ONE, { ...favorite, id: 'chat-7', name: 'Lise Meitner' }]);

    click(filterChip('Favorites'));

    expect(renderedNames()).toEqual(['Marie Curie', 'Lise Meitner']);
    expect(filterChip('Favorites').getAttribute('aria-pressed')).toBe('true');
    expect(filterChip('Favorites').classList.contains('is-active')).toBe(true);
  });

  it('keeps the conversation search hidden and shows the Favorites filter', () => {
    setChats([UNREAD_ONE]);

    const search = root.querySelector<HTMLElement>('.search-control');
    const favorites = filterChip('Favorites');

    expect(search).not.toBeNull();
    expect(search!.hasAttribute('hidden')).toBe(true);
    expect(favorites.hasAttribute('hidden')).toBe(false);
    expect(favorites.getAttribute('aria-pressed')).toBe('false');
  });

  it('switches the rendered conversations when the filter changes', () => {
    setChats([UNREAD_ONE, READ_ONE, UNREAD_TWO]);

    expect(renderedNames()).toEqual(['Ada Lovelace', 'Grace Hopper', 'Alan Turing']);

    click(filterChip('Unread'));

    expect(renderedNames()).toEqual(['Ada Lovelace', 'Alan Turing']);
    expect(filterChip('Unread').getAttribute('aria-pressed')).toBe('true');
    expect(filterChip('All').getAttribute('aria-pressed')).toBe('false');

    click(filterChip('All'));

    expect(renderedNames()).toEqual(['Ada Lovelace', 'Grace Hopper', 'Alan Turing']);
  });

  it('renders an empty preview for a chat with no last message', () => {
    setChats([chat({ id: 'chat-new', name: 'New Person', lastMessage: undefined })]);

    expect(renderedNames()).toEqual(['New Person']);
    const preview = normalize(root.querySelector<HTMLElement>('.conversation-rows .row-preview')?.textContent);
    expect(preview).toBe('');
    expect(preview).not.toContain('undefined');
  });

  it('shows an image icon for Attachment and a microphone icon for Voice message previews', () => {
    setChats([
      chat({ id: 'chat-img', name: 'Image Person', lastMessage: 'Attachment' }),
      chat({ id: 'chat-voice', name: 'Voice Person', lastMessage: 'Voice message' }),
      chat({ id: 'chat-text', name: 'Text Person', lastMessage: 'Hello' }),
    ]);

    const rows = Array.from(root.querySelectorAll<HTMLElement>('.conversation-row'));
    const byName = (name: string) => rows.find(row => normalize(row.querySelector('.row-name')?.textContent) === name);
    expect(byName('Image Person')?.querySelector('.row-preview .fa-image')).toBeTruthy();
    expect(byName('Voice Person')?.querySelector('.row-preview .fa-microphone')).toBeTruthy();
    expect(byName('Text Person')?.querySelector('.row-preview .preview-media-icon')).toBeNull();
    expect(normalize(byName('Voice Person')?.querySelector('.row-preview')?.textContent)).toBe('Voice message');
  });

  it('shows the number of unread conversations on the Unread chip', () => {
    setChats([
      UNREAD_ONE,
      chat({ id: 'chat-4', name: 'Katherine Johnson', unreadCount: 5 }),
      READ_ONE,
    ]);

    const unread = filterChip('Unread');

    expect(normalize(unread.textContent)).toBe('Unread 2');
    expect(normalize(unread.querySelector('.filter-count')?.textContent)).toBe('2');
  });

  it('excludes a conversation with an undefined unread count from Unread', () => {
    const noUnreadCount = chat({ id: 'chat-5', name: 'Margaret Hamilton' });
    setChats([noUnreadCount, UNREAD_ONE]);

    click(filterChip('Unread'));

    expect(renderedNames()).toEqual(['Ada Lovelace']);
    expect(normalize(filterChip('Unread').textContent)).toBe('Unread 1');
  });

  it('renders the Unread chip without a count when nothing is unread', () => {
    setChats([READ_ONE]);

    const unread = filterChip('Unread');

    expect(normalize(unread.textContent)).toBe('Unread');
    expect(unread.querySelector('.filter-count')).toBeNull();
  });

  it('keeps the default empty state for the All filter', () => {
    setChats([]);

    expect(normalize(root.querySelector('.list-empty')?.textContent)).toContain('No conversations yet');
    expect(normalize(root.querySelector('.list-empty')?.textContent)).toContain('Start one with the button above.');
  });

  it('shows a dedicated empty state without a Show all action for the Unread filter', () => {
    setChats([READ_ONE]);

    click(filterChip('Unread'));

    const empty = root.querySelector<HTMLElement>('.list-empty');
    expect(normalize(empty?.textContent)).toContain('No unread conversations');
    expect(normalize(empty?.textContent)).not.toContain('Show all');
    expect(root.querySelector('button.list-empty')).toBeNull();
  });

  it('shows a dedicated empty state for the Favorites filter', () => {
    setChats([READ_ONE]);

    click(filterChip('Favorites'));

    const empty = root.querySelector<HTMLElement>('.list-empty');
    expect(normalize(empty?.textContent)).toContain('No favorite conversations');
    expect(normalize(empty?.textContent)).toContain('Star a conversation to keep it here.');
  });

  it('reactively removes a conversation from Unread when its unread count clears', () => {
    setChats([UNREAD_ONE, UNREAD_TWO]);

    const selected: ChatResponse[] = [];
    fixture.componentInstance.chatSelected.subscribe(chat => selected.push(chat));

    click(filterChip('Unread'));
    expect(renderedNames()).toEqual(['Ada Lovelace', 'Alan Turing']);

    const unreadRow = Array.from(root.querySelectorAll<HTMLButtonElement>('.conversation-row'))
      .find(row => normalize(row.querySelector('.row-name')?.textContent) === 'Ada Lovelace');
    expect(unreadRow).toBeDefined();
    click(unreadRow!);

    expect(selected).toEqual([UNREAD_ONE]);

    // Simulate the parent clearing the unread count for the selected conversation.
    fixture.componentRef.setInput('chats', [{ ...UNREAD_ONE, unreadCount: 0 }, UNREAD_TWO]);
    fixture.componentRef.setInput('selectedChatId', UNREAD_ONE.id);
    fixture.detectChanges();

    expect(renderedNames()).toEqual(['Alan Turing']);
    expect(normalize(filterChip('Unread').textContent)).toBe('Unread 1');
  });

  it('reactively adds a conversation to Unread when it becomes unread', () => {
    setChats([READ_ONE]);

    click(filterChip('Unread'));
    expect(renderedNames()).toEqual([]);
    expect(normalize(filterChip('Unread').textContent)).toBe('Unread');

    setChats([{ ...READ_ONE, unreadCount: 3 }]);

    expect(renderedNames()).toEqual(['Grace Hopper']);
    expect(normalize(filterChip('Unread').textContent)).toBe('Unread 1');
  });

  it('hides the filter row while choosing a contact for a new conversation', () => {
    setChats([UNREAD_ONE]);

    click(root.querySelector<HTMLButtonElement>('.new-chat-button')!);

    expect(root.querySelector<HTMLElement>('.future-controls')).toBeNull();
    expect(filterRow()).toBeNull();
    expect(filterChips()).toEqual([]);
  });

  it('switches to All after creating a conversation from the Unread filter', () => {
    setChats([UNREAD_ONE, READ_ONE]);
    const selected: ChatResponse[] = [];
    fixture.componentInstance.chatSelected.subscribe(chat => selected.push(chat));

    click(filterChip('Unread'));
    expect(filterChip('Unread').getAttribute('aria-pressed')).toBe('true');

    click(root.querySelector<HTMLButtonElement>('.new-chat-button')!);
    const contactRow = Array.from(root.querySelectorAll<HTMLButtonElement>('.conversation-row'))
      .find(row => normalize(row.querySelector('.row-name')?.textContent) === 'Katherine Johnson');
    expect(contactRow).toBeDefined();
    click(contactRow!);

    expect(filterChip('All').getAttribute('aria-pressed')).toBe('true');
    expect(filterChip('All').classList.contains('is-active')).toBe(true);
    expect(filterChip('Unread').getAttribute('aria-pressed')).toBe('false');
    expect(filterChip('Unread').classList.contains('is-active')).toBe(false);
    expect(selected.map(chat => chat.id)).toEqual(['created-chat']);
    expect(chatService.createChat).toHaveBeenCalledWith({ recipientId: 'user-3' });
  });

  it('opens a chat sent in the backend wire shape (lowercase id)', () => {
    // Field names exactly as Jackson serializes ChatResponse for GET /api/v1/chats.
    const wireChat = JSON.parse(
      '{"id":"wire-chat","name":"Wire Chat","unreadCount":1,"senderId":"current-user","recipientId":"other-user","recipientOnline":false}'
    ) as ChatResponse;
    const selected: ChatResponse[] = [];
    fixture.componentInstance.chatSelected.subscribe(chat => selected.push(chat));

    setChats([wireChat]);
    expect(renderedNames()).toEqual(['Wire Chat']);

    click(root.querySelector<HTMLButtonElement>('.conversation-row')!);

    expect(selected.map(chat => chat.id)).toEqual(['wire-chat']);
  });
});
