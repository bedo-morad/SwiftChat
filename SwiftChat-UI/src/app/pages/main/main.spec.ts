import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { Main } from './main';
import { ChatResponse } from '../../services/models/chat-response';
import { ChatService } from '../../services/services/chat.service';
import { MessageService } from '../../services/services/message.service';
import { UserService } from '../../services/services/user.service';
import { UserResponse } from '../../services/models/user-response';
import { KeycloakService } from '../../utils/keycloak/keycloak-service';

const CHATS: ChatResponse[] = [
  {
    Id: 'chat-1',
    name: 'Ada Lovelace',
    lastMessage: 'Hello',
    lastMessageTime: new Date('2026-01-01T10:00:00Z').toString(),
    unreadCount: 2,
  },
  {
    Id: 'chat-2',
    name: 'Alan Turing',
    lastMessage: 'Hi',
    lastMessageTime: new Date('2026-01-01T09:00:00Z').toString(),
    unreadCount: 1,
  },
];

const CONTACT: UserResponse = {
  id: 'user-3',
  firstName: 'Katherine',
  lastName: 'Johnson',
  online: true,
  lastSeen: new Date('2026-01-01T10:00:00Z').toString(),
};

describe('Main', () => {
  let component: Main;
  let fixture: ComponentFixture<Main>;

  const chatService = {
    getChatsByRecipientId: () => of(CHATS.map(chat => ({ ...chat }))),
    createChat: () => of({ response: 'created-chat' }),
  };
  const messageService = {
    getMessagesByChatId: () => of([]),
    setMessagesToSeen: () => of(void 0),
  };
  const userService = {
    getAllUsersExceptSelf: () => of([CONTACT]),
  };
  const keycloakService = {
    keycloak: { tokenParsed: undefined },
    userId: 'current-user',
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Main],
      providers: [
        { provide: ChatService, useValue: chatService },
        { provide: MessageService, useValue: messageService },
        { provide: UserService, useValue: userService },
        { provide: KeycloakService, useValue: keycloakService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Main);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  function normalize(value: string | null | undefined): string {
    return (value ?? '').replace(/\s+/g, ' ').trim();
  }

  function filterChip(root: HTMLElement, label: string): HTMLButtonElement {
    const chip = Array.from(root.querySelectorAll<HTMLButtonElement>('.filter-chip'))
      .find(candidate => normalize(candidate.textContent).startsWith(label));
    if (!chip) {
      throw new Error(`Filter chip "${label}" not found`);
    }
    return chip;
  }

  function renderedNames(root: HTMLElement): string[] {
    return Array.from(root.querySelectorAll<HTMLElement>('.conversation-rows .row-name'))
      .map(row => normalize(row.textContent));
  }

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('removes a selected unread conversation from Unread while keeping it open', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();

    const unread = filterChip(root, 'Unread');
    unread.click();
    fixture.detectChanges();

    expect(renderedNames(root)).toEqual(['Ada Lovelace', 'Alan Turing']);
    expect(normalize(unread.textContent)).toBe('Unread 2');

    const adaRow = Array.from(root.querySelectorAll<HTMLButtonElement>('.conversation-row'))
      .find(row => normalize(row.querySelector('.row-name')?.textContent) === 'Ada Lovelace');
    expect(adaRow).toBeDefined();
    adaRow!.click();
    fixture.detectChanges();

    expect(renderedNames(root)).toEqual(['Alan Turing']);
    expect(normalize(unread.textContent)).toBe('Unread 1');
    expect(normalize(root.querySelector('.chat-panel h2')?.textContent)).toBe('Ada Lovelace');
  });

  it('shows a chat created from the picker under All after starting on Unread', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();

    filterChip(root, 'Unread').click();
    fixture.detectChanges();
    expect(renderedNames(root)).toEqual(['Ada Lovelace', 'Alan Turing']);

    root.querySelector<HTMLButtonElement>('.new-chat-button')!.click();
    fixture.detectChanges();

    const contactRow = Array.from(root.querySelectorAll<HTMLButtonElement>('.conversation-row'))
      .find(row => normalize(row.querySelector('.row-name')?.textContent) === 'Katherine Johnson');
    expect(contactRow).toBeDefined();
    contactRow!.click();
    fixture.detectChanges();

    expect(filterChip(root, 'All').getAttribute('aria-pressed')).toBe('true');
    expect(filterChip(root, 'Unread').getAttribute('aria-pressed')).toBe('false');
    expect(renderedNames(root)).toContain('Katherine Johnson');
  });
});
