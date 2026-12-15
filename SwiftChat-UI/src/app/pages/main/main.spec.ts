import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { ToastService } from '../../utils/toast/toast-service';

import { Main } from './main';
import { ChatResponse } from '../../services/models/chat-response';
import { ChatService } from '../../services/services/chat.service';
import { MessageService } from '../../services/services/message.service';
import { UserService } from '../../services/services/user.service';
import { UserResponse } from '../../services/models/user-response';
import { KeycloakService } from '../../utils/keycloak/keycloak-service';

const CHATS: ChatResponse[] = [
  {
    id: 'chat-1',
    name: 'Ada Lovelace',
    lastMessage: 'Hello',
    lastMessageTime: new Date('2026-01-01T10:00:00Z').toString(),
    unreadCount: 2,
  },
  {
    id: 'chat-2',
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
    getChatsByRecipientId: vi.fn(() => of(CHATS.map(chat => ({ ...chat })))),
    createChat: vi.fn(() => of({ response: 'created-chat' })),
    setFavorite: vi.fn(),
  };
  const toast = {
    error: vi.fn(),
  };
  const messageService = {
    getMessagesByChatId: () => of([]),
    setMessagesToSeen: () => of(void 0),
    deleteMessage: vi.fn(() => of(void 0)),
    saveMessage: vi.fn(() => of({ id: 77, content: 'hi', type: 'TEXT', senderId: 'current-user', recipientId: 'other', state: 'SENT' })),
    uploadMessage: vi.fn(() => of({ id: 78, type: 'IMAGE', senderId: 'current-user', recipientId: 'other', state: 'SENT' })),
    getMessageMedia: vi.fn(() => of(new Blob(['voice'], {type: 'audio/webm'}))),
  };
  const userService = {
    getAllUsersExceptSelf: () => of([CONTACT]),
  };
  const keycloakService = {
    keycloak: { tokenParsed: undefined },
    userId: 'current-user',
  };

  beforeEach(async () => {
    chatService.createChat.mockClear();
    chatService.getChatsByRecipientId.mockClear();
    chatService.getChatsByRecipientId.mockImplementation(() => of(CHATS.map(chat => ({ ...chat }))));
    messageService.deleteMessage.mockReset();
    messageService.deleteMessage.mockImplementation(() => of(void 0));
    messageService.saveMessage.mockReset();
    messageService.saveMessage.mockImplementation(() => of({ id: 77, content: 'hi', type: 'TEXT', senderId: 'current-user', recipientId: 'other', state: 'SENT' }));
    chatService.setFavorite.mockReset();
    toast.error.mockReset();
    chatService.setFavorite.mockImplementation((params: { chatId: string; body: { favorite: boolean } }) =>
      of({ favoritedAt: params.body.favorite ? '2026-01-02T10:00:00' : null })
    );

    await TestBed.configureTestingModule({
      imports: [Main],
      providers: [
        { provide: ChatService, useValue: chatService },
        { provide: MessageService, useValue: messageService },
        { provide: UserService, useValue: userService },
        { provide: KeycloakService, useValue: keycloakService },
        { provide: ToastService, useValue: toast },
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

  function openConversation(root: HTMLElement, name: string): void {
    const row = Array.from(root.querySelectorAll<HTMLButtonElement>('.conversation-row'))
      .find(candidate => normalize(candidate.querySelector('.row-name')?.textContent) === name);
    if (!row) {
      throw new Error(`Conversation row "${name}" not found`);
    }
    row.click();
    fixture.detectChanges();
  }

  function favoriteStar(root: HTMLElement): HTMLButtonElement {
    const star = root.querySelector<HTMLButtonElement>('.chat-header .favorite-button');
    if (!star) {
      throw new Error('Favorite button not found');
    }
    return star;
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

  it('keeps the favorite star when an existing favorite opens from the picker', () => {
    const root = fixture.nativeElement as HTMLElement;
    component.chats.set([
      { ...CHATS[0], favoritedAt: '2026-01-01T10:00:00' },
      { ...CHATS[1] },
    ]);
    chatService.createChat.mockReturnValueOnce(of({ response: 'chat-1' }));
    fixture.detectChanges();

    root.querySelector<HTMLButtonElement>('.new-chat-button')!.click();
    fixture.detectChanges();

    const contactRow = Array.from(root.querySelectorAll<HTMLButtonElement>('.conversation-row'))
      .find(row => normalize(row.querySelector('.row-name')?.textContent) === 'Katherine Johnson');
    expect(contactRow).toBeDefined();
    contactRow!.click();
    fixture.detectChanges();

    expect(component.selectedChat().favoritedAt).toBe('2026-01-01T10:00:00');
    expect(favoriteStar(root).getAttribute('aria-pressed')).toBe('true');
  });

  it('marks the open chat as a favorite and updates the list row', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();

    openConversation(root, 'Ada Lovelace');
    favoriteStar(root).click();
    fixture.detectChanges();

    expect(favoriteStar(root).getAttribute('aria-pressed')).toBe('true');
    expect(component.selectedChat().favoritedAt).toBe('2026-01-02T10:00:00');
    expect(component.chats().find(chat => chat.id === 'chat-1')?.favoritedAt)
      .toBe('2026-01-02T10:00:00');
    expect(chatService.setFavorite).toHaveBeenCalledWith({
      chatId: 'chat-1',
      body: { favorite: true },
    });
  });

  it('keeps an unfavorited chat open while removing it from Favorites', () => {
    const root = fixture.nativeElement as HTMLElement;
    component.chats.set([
      { ...CHATS[0], favoritedAt: '2026-01-01T10:00:00' },
      { ...CHATS[1] },
    ]);
    fixture.detectChanges();

    filterChip(root, 'Favorites').click();
    fixture.detectChanges();
    expect(renderedNames(root)).toEqual(['Ada Lovelace']);

    openConversation(root, 'Ada Lovelace');
    favoriteStar(root).click();
    fixture.detectChanges();

    expect(normalize(root.querySelector('.chat-panel h2')?.textContent)).toBe('Ada Lovelace');
    expect(renderedNames(root)).toEqual([]);
    expect(favoriteStar(root).getAttribute('aria-pressed')).toBe('false');
  });

  it('reverts the star when the favorite request fails', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();

    openConversation(root, 'Ada Lovelace');
    chatService.setFavorite.mockReturnValueOnce(throwError(() => new Error('fail')));

    favoriteStar(root).click();
    fixture.detectChanges();

    expect(favoriteStar(root).getAttribute('aria-pressed')).toBe('false');
    expect(component.selectedChat().favoritedAt).toBeFalsy();
    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  const OWN_MESSAGE = {
    id: 11, senderId: 'current-user', recipientId: 'other-user',
    content: 'mine', type: 'TEXT', state: 'SEEN', createdAt: new Date('2026-01-01T10:00:00Z').toString(),
  } as any;
  const OTHER_MESSAGE = {
    id: 12, senderId: 'other-user', recipientId: 'current-user',
    content: 'theirs', type: 'TEXT', state: 'SEEN', createdAt: new Date('2026-01-01T10:01:00Z').toString(),
  } as any;

  function openChatWithMessages(root: HTMLElement): void {
    openConversation(root, 'Ada Lovelace');
    component.selectedChat.set({
      ...CHATS[0], senderId: 'current-user', recipientId: 'other-user',
    });
    component.chatMessages.set([{ ...OWN_MESSAGE }, { ...OTHER_MESSAGE }]);
    fixture.detectChanges();
  }

  function messageTrigger(root: HTMLElement): HTMLButtonElement {
    const trigger = root.querySelector<HTMLButtonElement>('.message-menu-trigger');
    if (!trigger) throw new Error('Message menu trigger not found');
    return trigger;
  }

  function openDeleteConfirm(root: HTMLElement): void {
    messageTrigger(root).click();
    fixture.detectChanges();
    const item = root.querySelector<HTMLButtonElement>('.message-menu-item.delete-item');
    if (!item) throw new Error('Delete menu item not found');
    item.click();
    fixture.detectChanges();
  }

  it('shows the message actions trigger only on own messages', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);

    const triggers = root.querySelectorAll('.message-menu-trigger');
    expect(triggers.length).toBe(1);
    expect(triggers[0].closest('.message-row')?.getAttribute('data-message-id')).toBe('11');
    expect(normalize(triggers[0].getAttribute('aria-label'))).toBe('Message actions');
  });

  it('opens the delete-only menu under the bubble by default', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);

    messageTrigger(root).click();
    fixture.detectChanges();

    const menu = root.querySelector('.message-menu');
    expect(menu).toBeTruthy();
    expect(menu!.classList.contains('menu-above')).toBe(false);
    expect(normalize(menu!.textContent)).toBe('Delete');
    expect(root.querySelectorAll('.message-menu-item').length).toBe(1);
  });

  it('flips the menu above when there is no space below the bubble', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);

    const bubble = root.querySelector('.message-bubble') as HTMLElement;
    const stream = root.querySelector('.message-stream') as HTMLElement;
    bubble.getBoundingClientRect = () => ({ top: 90, bottom: 100, left: 0, right: 100, width: 100, height: 10, x: 0, y: 90, toJSON: () => ({}) }) as DOMRect;
    stream.getBoundingClientRect = () => ({ top: 0, bottom: 110, left: 0, right: 100, width: 100, height: 110, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;

    messageTrigger(root).click();
    fixture.detectChanges();

    expect(root.querySelector('.message-menu')?.classList.contains('menu-above')).toBe(true);
  });

  it('shows a compact delete confirmation without a message preview', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);

    openDeleteConfirm(root);

    const modal = root.querySelector('.delete-modal');
    expect(modal).toBeTruthy();
    expect(normalize(modal!.querySelector('h2')?.textContent)).toBe('Delete this message?');
    expect(normalize(modal!.textContent)).toContain('permanently remove this message for everyone');
    expect(normalize(modal!.textContent)).not.toContain('mine');
    expect(normalize(modal!.querySelector('.delete-cancel')?.textContent)).toBe('Cancel');
    expect(normalize(modal!.querySelector('.delete-confirm')?.textContent)).toBe('Delete');
  });

  it('confirming delete calls the service with the message id and removes it', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);

    openDeleteConfirm(root);
    root.querySelector<HTMLButtonElement>('.delete-confirm')!.click();
    fixture.detectChanges();

    expect(messageService.deleteMessage).toHaveBeenCalledWith({ messageId: 11 });
    expect(component.chatMessages().map(message => message.id)).toEqual([12]);
    expect(root.querySelector('.delete-modal')).toBeNull();
  });

  it('cancel and Escape dismiss the confirmation without deleting', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);

    openDeleteConfirm(root);
    root.querySelector<HTMLButtonElement>('.delete-cancel')!.click();
    fixture.detectChanges();
    expect(messageService.deleteMessage).not.toHaveBeenCalled();
    expect(component.chatMessages().map(message => message.id)).toEqual([11, 12]);

    openDeleteConfirm(root);
    const modal = root.querySelector('.delete-modal') as HTMLElement;
    modal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(component.deleteCandidate()).toBeNull();
    expect(messageService.deleteMessage).not.toHaveBeenCalled();
    expect(component.chatMessages().map(message => message.id)).toEqual([11, 12]);
  });

  it('restores the message and shows a toast when delete fails', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);
    messageService.deleteMessage.mockImplementationOnce(() => throwError(() => ({ status: 500 })));

    openDeleteConfirm(root);
    root.querySelector<HTMLButtonElement>('.delete-confirm')!.click();
    fixture.detectChanges();

    expect(component.chatMessages().map(message => message.id)).toEqual([11, 12]);
    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  it('treats a 404 delete response as already gone', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);
    messageService.deleteMessage.mockImplementationOnce(() => throwError(() => ({ status: 404 })));

    openDeleteConfirm(root);
    root.querySelector<HTMLButtonElement>('.delete-confirm')!.click();
    fixture.detectChanges();

    expect(component.chatMessages().map(message => message.id)).toEqual([12]);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('carries the server id on a locally sent message', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);
    component.messageContent = 'hi';

    (component as any).sendMessage();
    fixture.detectChanges();

    expect(messageService.saveMessage).toHaveBeenCalled();
    expect(component.chatMessages().at(-1)?.id).toBe(77);
  });

  it('carries the server id on a locally uploaded image', async () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);

    const file = new File(['img'], 'photo.jpg', {type: 'image/jpeg'});
    (component as any).uploadMedia({files: [file]});
    await new Promise(resolve => setTimeout(resolve, 30));
    fixture.detectChanges();

    expect(messageService.uploadMessage).toHaveBeenCalledWith(expect.objectContaining({chatId: 'chat-1'}));
    expect(component.chatMessages().at(-1)?.id).toBe(78);
    expect(component.chatMessages().at(-1)?.type).toBe('IMAGE');
  });

  it('carries the server id on a locally recorded voice message', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);
    (URL as any).createObjectURL = vi.fn(() => 'blob:voice');

    (component as any).uploadRecordedVoice(new Blob(['x'], {type: 'audio/webm'}), 'chat-1');
    fixture.detectChanges();

    expect(messageService.uploadMessage).toHaveBeenCalledWith(expect.objectContaining({
      chatId: 'chat-1',
      messageType: 'AUDIO',
    }));
    expect(component.chatMessages().at(-1)?.id).toBe(78);
    expect(component.chatMessages().at(-1)?.type).toBe('AUDIO');
  });

  it('removes the message on a DELETED notification in the open chat and carries inbound ids', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);
    const handle = (component as any).handleNotification.bind(component);

    handle({
      type: 'MESSAGE', chatId: 'chat-1', messageId: 55, senderId: 'other-user',
      recipientId: 'current-user', content: 'inbound', messageType: 'TEXT',
    });
    expect(component.chatMessages().at(-1)?.id).toBe(55);

    handle({ type: 'DELETED', chatId: 'chat-1', messageId: 11, senderId: 'current-user', recipientId: 'other-user' });
    fixture.detectChanges();
    expect(component.chatMessages().map(message => message.id)).toEqual([12, 55]);

    const chatsCalls = chatService.getChatsByRecipientId.mock.calls.length;
    handle({ type: 'DELETED', chatId: 'chat-1', messageId: 11, senderId: 'current-user', recipientId: 'other-user' });
    fixture.detectChanges();
    expect(component.chatMessages().map(message => message.id)).toEqual([12, 55]);
    expect(chatService.getChatsByRecipientId.mock.calls.length).toBe(chatsCalls);
  });

  it('refetches chats on DELETED when not selected without creating a chat or bumping unread', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    const handle = (component as any).handleNotification.bind(component);
    const callsBefore = chatService.getChatsByRecipientId.mock.calls.length;

    handle({ type: 'DELETED', chatId: 'chat-unknown', messageId: 99, senderId: 'other-user', recipientId: 'current-user' });
    fixture.detectChanges();

    expect(chatService.getChatsByRecipientId.mock.calls.length).toBeGreaterThan(callsBefore);
    expect(component.chats().map(chat => chat.id)).toEqual(['chat-1', 'chat-2']);
    expect(component.chats().find(chat => chat.id === 'chat-1')?.unreadCount).toBe(2);
  });
});
