import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { ToastService } from '../../utils/toast/toast-service';

import { Main } from './main';
import { stubViewerDom } from './image-viewer/image-viewer.testing';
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

  // jsdom has no matchMedia. Only the phone query is asked for.
  let isPhone = false;
  const phoneQuery = new class extends EventTarget {
    get matches(): boolean { return isPhone; }
  }();

  beforeEach(() => {
    isPhone = false;
    window.matchMedia = () => phoneQuery as unknown as MediaQueryList;
  });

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
    pinMessage: vi.fn((params: any) => of({ chatId: 'chat-1', pinnedMessageId: params?.messageId ?? 11 })),
    unpinMessage: vi.fn(() => of({ chatId: 'chat-1', pinnedMessageId: null })),
    editMessage: vi.fn((params: any) => of({ id: params?.messageId ?? 11, content: params?.body?.content ?? 'updated', type: 'TEXT', editedAt: '2026-01-01T11:30:00' })),
    saveMessage: vi.fn(() => of({ id: 77, content: 'hi', type: 'TEXT', senderId: 'current-user', recipientId: 'other', state: 'SENT' })),
    uploadMessage: vi.fn(() => of({ id: 78, type: 'IMAGE', senderId: 'current-user', recipientId: 'other', state: 'SENT' })),
    getMessageMedia: vi.fn(() => of(new Blob(['voice'], {type: 'audio/webm'}))),
  };
  const userService = {
    getAllUsersExceptSelf: () => of([CONTACT]),
  };
  const keycloakService = {
    keycloak: { tokenParsed: undefined as { sub: string } | undefined },
    getValidToken: vi.fn(async () => 'token'),
    userId: 'current-user',
  };

  beforeEach(async () => {
    vi.stubGlobal('ResizeObserver', class {
      observe(): void {}
      disconnect(): void {}
    });
    chatService.createChat.mockClear();
    chatService.getChatsByRecipientId.mockClear();
    chatService.getChatsByRecipientId.mockImplementation(() => of(CHATS.map(chat => ({ ...chat }))));
    messageService.deleteMessage.mockReset();
    messageService.deleteMessage.mockImplementation(() => of(void 0));
    messageService.pinMessage.mockReset();
    messageService.pinMessage.mockImplementation((params: any) => of({ chatId: 'chat-1', pinnedMessageId: params.messageId }));
    messageService.unpinMessage.mockReset();
    messageService.unpinMessage.mockImplementation(() => of({ chatId: 'chat-1', pinnedMessageId: null }));
    messageService.editMessage.mockReset();
    messageService.editMessage.mockImplementation((params: any) =>
      of({ id: params.messageId, content: params.body.content, type: 'TEXT', editedAt: '2026-01-01T11:30:00' }));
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
    expect(chatService.createChat).toHaveBeenCalledWith({ recipientId: 'user-3' });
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

  it('shows the message actions trigger on own and received messages', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);

    const triggers = root.querySelectorAll('.message-menu-trigger');
    expect(triggers.length).toBe(2);
    expect(Array.from(triggers).map(t => t.closest('.message-row')?.getAttribute('data-message-id'))).toEqual(['11', '12']);
    expect(normalize(triggers[0].getAttribute('aria-label'))).toBe('Message actions');
  });

  it('opens the menu under the bubble by default with Edit, Pin above Delete', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);

    messageTrigger(root).click();
    fixture.detectChanges();

    const menu = root.querySelector('.message-menu');
    expect(menu).toBeTruthy();
    expect(menu!.classList.contains('menu-above')).toBe(false);
    expect(normalize(menu!.textContent)).toBe('EditPinDelete');
    const items = root.querySelectorAll('.message-menu-item');
    expect(items.length).toBe(3);
    expect(items[0].classList.contains('edit-item')).toBe(true);
    expect(items[1].classList.contains('pin-item')).toBe(true);
    expect(items[2].classList.contains('delete-item')).toBe(true);
    expect(menu!.querySelectorAll('.message-menu-divider').length).toBe(2);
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

    const file = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'photo.jpg', {type: 'image/jpeg'});
    (component as any).uploadMedia({files: [file]});
    await new Promise(resolve => setTimeout(resolve, 30));
    fixture.detectChanges();

    expect(messageService.uploadMessage).toHaveBeenCalledWith(expect.objectContaining({chatId: 'chat-1'}));
    expect(component.chatMessages().at(-1)?.id).toBe(78);
    expect(component.chatMessages().at(-1)?.type).toBe('IMAGE');
  });

  it('offers only displayable image types in the file picker', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);

    expect(root.querySelector<HTMLInputElement>('input[type="file"]')?.accept)
      .toBe('image/jpeg, image/png, image/gif, image/webp');
  });

  it('refuses a file that is not a supported image without uploading it', async () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);
    messageService.uploadMessage.mockClear();
    const before = component.chatMessages();
    const target = {files: [new File(['<svg/>'], 'photo.png', {type: 'image/png'})], value: 'photo.png'};

    (component as any).uploadMedia(target);
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));

    expect(toast.error).toHaveBeenCalledWith('Only JPG, PNG, GIF and WebP images can be sent');
    expect(messageService.uploadMessage).not.toHaveBeenCalled();
    expect(component.chatMessages()).toBe(before);
    expect(target.value).toBe('');
  });

  it.each([
    [400, 'Only JPG, PNG, GIF and WebP images can be sent'],
    [500, 'Could not send image. Try again.'],
  ])('shows a message and adds nothing when the upload fails with %i', async (status, text) => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);
    messageService.uploadMessage.mockImplementationOnce(() => throwError(() => ({status})));
    const before = component.chatMessages();

    (component as any).uploadMedia({files: [new File(['GIF89a'], 'photo.gif', {type: 'image/gif'})]});
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));

    expect(toast.error).toHaveBeenCalledWith(text);
    expect(component.chatMessages()).toBe(before);
  });

  it.each([
    [50 * 1024 * 1024, 1],
    [50 * 1024 * 1024 + 1, 0],
  ])('uploads an image of %i bytes %i time(s), limited to 50 MB', async (size, uploads) => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);
    messageService.uploadMessage.mockClear();
    const file = new File(['GIF89a'], 'photo.gif', {type: 'image/gif'});
    Object.defineProperty(file, 'size', {value: size});

    (component as any).uploadMedia({files: [file]});
    await vi.waitFor(() =>
      expect(messageService.uploadMessage.mock.calls.length + toast.error.mock.calls.length).toBe(1));

    expect(messageService.uploadMessage).toHaveBeenCalledTimes(uploads);
    if (!uploads) {
      expect(toast.error).toHaveBeenCalledWith('Images can be up to 50 MB');
    }
  });

  it('sends an image to the chat it was picked in when the chat is switched before the file loads', async () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);
    messageService.uploadMessage.mockClear();

    (component as any).uploadMedia({files: [new File(['GIF89a'], 'photo.gif', {type: 'image/gif'})]});
    openConversation(root, 'Alan Turing');
    const before = component.chatMessages();
    await vi.waitFor(() => expect(messageService.uploadMessage).toHaveBeenCalledTimes(1));

    expect(messageService.uploadMessage).toHaveBeenCalledWith(expect.objectContaining({chatId: 'chat-1'}));
    expect(component.selectedChat().id).toBe('chat-2');
    expect(component.chatMessages()).toBe(before);
  });

  it('does not add an uploaded image to another chat opened before the response arrives', async () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);
    messageService.uploadMessage.mockClear();
    const response = new Subject<any>();
    messageService.uploadMessage.mockImplementationOnce(() => response);

    (component as any).uploadMedia({files: [new File(['GIF89a'], 'photo.gif', {type: 'image/gif'})]});
    await vi.waitFor(() => expect(messageService.uploadMessage).toHaveBeenCalledTimes(1));
    openConversation(root, 'Alan Turing');
    const before = component.chatMessages();
    response.next({id: 78, type: 'IMAGE'});

    expect(component.selectedChat().id).toBe('chat-2');
    expect(component.chatMessages()).toBe(before);
  });

  it.each([
    ['its chat is still open', false],
    ['another chat was opened', true],
  ])('shows a sent image in the chat list when %s', async (_, switchChat) => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);
    messageService.uploadMessage.mockClear();
    const response = new Subject<any>();
    messageService.uploadMessage.mockImplementationOnce(() => response);
    const chat = (id: string) => component.chats().find(candidate => candidate.id === id)!;
    const {lastMessageTime, unreadCount} = chat('chat-1');

    (component as any).uploadMedia({files: [new File(['GIF89a'], 'photo.gif', {type: 'image/gif'})]});
    await vi.waitFor(() => expect(messageService.uploadMessage).toHaveBeenCalledTimes(1));
    if (switchChat) {
      openConversation(root, 'Alan Turing');
    }
    const other = chat('chat-2');
    response.next({id: 78, type: 'IMAGE'});

    expect(chat('chat-1').lastMessage).toBe('Attachment');
    expect(chat('chat-1').lastMessageTime).not.toBe(lastMessageTime);
    expect(chat('chat-1').unreadCount).toBe(unreadCount);
    expect(chat('chat-2')).toBe(other);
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

  function openEditEditor(root: HTMLElement): HTMLTextAreaElement {
    messageTrigger(root).click();
    fixture.detectChanges();
    const item = root.querySelector<HTMLButtonElement>('.message-menu-item.edit-item');
    if (!item) throw new Error('Edit menu item not found');
    item.click();
    fixture.detectChanges();
    const textarea = root.querySelector<HTMLTextAreaElement>('.message-editor-input');
    if (!textarea) throw new Error('Edit textarea not found');
    return textarea;
  }

  function setEditDraft(textarea: HTMLTextAreaElement, value: string): void {
    textarea.value = value;
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  }

  function triggerForRow(root: HTMLElement, messageId: string): HTMLButtonElement {
    const row = Array.from(root.querySelectorAll<HTMLElement>('.message-row'))
      .find(candidate => candidate.getAttribute('data-message-id') === messageId);
    const trigger = row?.querySelector<HTMLButtonElement>('.message-menu-trigger');
    if (!trigger) throw new Error(`Trigger for message ${messageId} not found`);
    return trigger;
  }

  it('shows Edit only on own TEXT messages, not own IMAGE/AUDIO or incoming', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openConversation(root, 'Ada Lovelace');
    component.selectedChat.set({ ...CHATS[0], senderId: 'current-user', recipientId: 'other-user' });
    component.chatMessages.set([
      { ...OWN_MESSAGE },
      { id: 21, senderId: 'current-user', recipientId: 'other-user', type: 'IMAGE', state: 'SEEN', createdAt: OWN_MESSAGE.createdAt } as any,
      { id: 22, senderId: 'current-user', recipientId: 'other-user', type: 'AUDIO', state: 'SEEN', createdAt: OWN_MESSAGE.createdAt } as any,
      { ...OTHER_MESSAGE },
    ]);
    fixture.detectChanges();

    for (const id of ['21', '22']) {
      triggerForRow(root, id).click();
      fixture.detectChanges();
      expect(root.querySelector('.message-menu-item.edit-item')).toBeNull();
      expect(root.querySelector('.message-menu-item.delete-item')).toBeTruthy();
      expect(root.querySelector('.message-menu-item.pin-item')).toBeTruthy();
      (component as any).closeMessageMenu();
      fixture.detectChanges();
    }

    triggerForRow(root, '11').click();
    fixture.detectChanges();
    expect(root.querySelector('.message-menu-item.edit-item')).toBeTruthy();
    (component as any).closeMessageMenu();
    fixture.detectChanges();

    triggerForRow(root, '12').click();
    fixture.detectChanges();
    expect(root.querySelector('.message-row[data-message-id="12"] .message-menu-trigger')).toBeTruthy();
    expect(root.querySelector('.message-row[data-message-id="12"] .message-menu-item.edit-item')).toBeNull();
    expect(root.querySelector('.message-row[data-message-id="12"] .message-menu-item.delete-item')).toBeNull();
    expect(normalize(root.querySelector('.message-row[data-message-id="12"] .message-menu-item.pin-item')?.textContent)).toBe('Pin');
  });

  it('clicking Edit opens the inline editor prefilled and hides the trigger', async () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);

    openEditEditor(root);
    await fixture.whenStable();
    fixture.detectChanges();
    const textarea = root.querySelector<HTMLTextAreaElement>('.message-editor-input')!;

    expect(textarea.value).toBe('mine');
    expect(normalize(root.querySelector('.message-editor-label')?.textContent)).toBe('EDITING');
    expect(root.querySelector('.message-row[data-message-id="11"] .message-menu-trigger')).toBeNull();
    expect(root.querySelector('.message-row[data-message-id="11"] .message-meta')).toBeNull();
    expect(root.querySelector('.message-row[data-message-id="11"] .message-content')).toBeNull();
    expect(normalize(root.querySelector('.message-editor-cancel')?.textContent)).toBe('Cancel');
    expect(normalize(root.querySelector('.message-editor-save')?.textContent)).toBe('Save');
  });

  it('saving calls the service, updates the bubble and marker', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);

    const textarea = openEditEditor(root);
    setEditDraft(textarea, 'updated');
    root.querySelector<HTMLButtonElement>('.message-editor-save')!.click();
    fixture.detectChanges();

    expect(messageService.editMessage).toHaveBeenCalledWith({ messageId: 11, body: { content: 'updated' } });
    expect(component.chatMessages().find(m => m.id === 11)?.content).toBe('updated');
    expect(component.chatMessages().find(m => m.id === 11)?.editedAt).toBe('2026-01-01T11:30:00');
    expect(root.querySelector('.message-editor')).toBeNull();
    const editedRow = root.querySelector('.message-row[data-message-id="11"]');
    expect(normalize(editedRow?.querySelector('.message-edited')?.textContent)).toBe('edited ·');
    // Single timestamp: the created time only, no editedAt time rendered.
    expect(editedRow?.querySelectorAll('time').length).toBe(1);
  });

  it('updates the chat preview when editing the last message', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openConversation(root, 'Ada Lovelace');
    component.selectedChat.set({ ...CHATS[0], senderId: 'current-user', recipientId: 'other-user', lastMessage: 'mine' });
    component.chatMessages.set([{ ...OWN_MESSAGE }]);
    component.chats.set([{ ...CHATS[0], senderId: 'current-user', recipientId: 'other-user', lastMessage: 'mine' }, { ...CHATS[1] }]);
    fixture.detectChanges();

    const textarea = openEditEditor(root);
    setEditDraft(textarea, 'updated preview');
    root.querySelector<HTMLButtonElement>('.message-editor-save')!.click();
    fixture.detectChanges();

    expect(component.chats().find(c => c.id === 'chat-1')?.lastMessage).toBe('updated preview');
  });

  it('Cancel and Escape discard the draft without calling the service', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);

    let textarea = openEditEditor(root);
    setEditDraft(textarea, 'discarded');
    root.querySelector<HTMLButtonElement>('.message-editor-cancel')!.click();
    fixture.detectChanges();
    expect(messageService.editMessage).not.toHaveBeenCalled();
    expect(component.chatMessages().find(m => m.id === 11)?.content).toBe('mine');
    expect(root.querySelector('.message-editor')).toBeNull();

    textarea = openEditEditor(root);
    setEditDraft(textarea, 'discarded again');
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(messageService.editMessage).not.toHaveBeenCalled();
    expect(component.chatMessages().find(m => m.id === 11)?.content).toBe('mine');
    expect(root.querySelector('.message-editor')).toBeNull();
  });

  it('Enter saves the edit', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);

    const textarea = openEditEditor(root);
    setEditDraft(textarea, 'via enter');
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    fixture.detectChanges();

    expect(messageService.editMessage).toHaveBeenCalledWith({ messageId: 11, body: { content: 'via enter' } });
    expect(component.chatMessages().find(m => m.id === 11)?.content).toBe('via enter');
  });

  it('blank draft disables Save', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);

    const textarea = openEditEditor(root);
    setEditDraft(textarea, '   ');
    fixture.detectChanges();

    expect(root.querySelector<HTMLButtonElement>('.message-editor-save')!.disabled).toBe(true);
    expect(textarea.placeholder).toContain('Edit message');
  });

  it('blocks a second save while one is pending', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);
    const pending = new Subject<any>();
    messageService.editMessage.mockImplementationOnce(() => pending.asObservable());

    const textarea = openEditEditor(root);
    setEditDraft(textarea, 'updated');
    const save = root.querySelector<HTMLButtonElement>('.message-editor-save')!;
    save.click();
    fixture.detectChanges();
    save.click();
    (component as any).saveEdit();
    fixture.detectChanges();

    expect(messageService.editMessage).toHaveBeenCalledTimes(1);
    pending.next({ id: 11, content: 'updated', editedAt: '2026-01-01T11:30:00' });
    pending.complete();
    fixture.detectChanges();
    expect(component.chatMessages().find(m => m.id === 11)?.content).toBe('updated');
  });

  it('keeps the editor and draft on service error with a toast', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);
    messageService.editMessage.mockImplementationOnce(() => throwError(() => ({ status: 500 })));

    const textarea = openEditEditor(root);
    setEditDraft(textarea, 'unsaved');
    root.querySelector<HTMLButtonElement>('.message-editor-save')!.click();
    fixture.detectChanges();

    expect(root.querySelector('.message-editor')).toBeTruthy();
    expect((root.querySelector<HTMLTextAreaElement>('.message-editor-input'))!.value).toBe('unsaved');
    expect(component.chatMessages().find(m => m.id === 11)?.content).toBe('mine');
    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  it('cancels editing when switching chats', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);
    openEditEditor(root);
    expect(root.querySelector('.message-editor')).toBeTruthy();

    openConversation(root, 'Alan Turing');
    fixture.detectChanges();

    expect(component.editingMessageId()).toBeNull();
    expect(root.querySelector('.message-editor')).toBeNull();
  });

  it('updates the open chat on an incoming EDIT notification by id, and the originator echo is a no-op', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);
    const handle = (component as any).handleNotification.bind(component);

    handle({
      type: 'EDIT', chatId: 'chat-1', messageId: 11, senderId: 'current-user', recipientId: 'other-user',
      content: 'edited elsewhere', editedAt: '2026-01-01T12:00:00',
    });
    fixture.detectChanges();
    expect(component.chatMessages().find(m => m.id === 11)?.content).toBe('edited elsewhere');
    expect(component.chatMessages().find(m => m.id === 11)?.editedAt).toBe('2026-01-01T12:00:00');
    expect(component.chatMessages().length).toBe(2);

    // Originator echo: same content already applied from the HTTP response.
    handle({
      type: 'EDIT', chatId: 'chat-1', messageId: 11, senderId: 'current-user', recipientId: 'other-user',
      content: 'edited elsewhere', editedAt: '2026-01-01T12:00:00',
    });
    fixture.detectChanges();
    expect(component.chatMessages().length).toBe(2);
    expect(component.chatMessages().find(m => m.id === 11)?.content).toBe('edited elsewhere');
  });

  it('refetches chats on EDIT for an unselected chat without a phantom chat or unread bump', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    const handle = (component as any).handleNotification.bind(component);
    const callsBefore = chatService.getChatsByRecipientId.mock.calls.length;

    handle({
      type: 'EDIT', chatId: 'chat-unknown', messageId: 99, senderId: 'other-user', recipientId: 'current-user',
      content: 'changed', editedAt: '2026-01-01T12:00:00',
    });
    fixture.detectChanges();

    expect(chatService.getChatsByRecipientId.mock.calls.length).toBeGreaterThan(callsBefore);
    expect(component.chats().map(chat => chat.id)).toEqual(['chat-1', 'chat-2']);
    expect(component.chats().find(chat => chat.id === 'chat-1')?.unreadCount).toBe(2);
  });

  it('a pending save completing does not discard a newer editor opened on another message', async () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openConversation(root, 'Ada Lovelace');
    component.selectedChat.set({ ...CHATS[0], senderId: 'current-user', recipientId: 'other-user' });
    component.chatMessages.set([
      { ...OWN_MESSAGE },
      { id: 13, senderId: 'current-user', recipientId: 'other-user', content: 'second', type: 'TEXT', state: 'SEEN', createdAt: OWN_MESSAGE.createdAt } as any,
    ]);
    fixture.detectChanges();
    const pending = new Subject<any>();
    messageService.editMessage.mockImplementationOnce(() => pending.asObservable());

    const firstTextarea = openEditEditor(root);
    setEditDraft(firstTextarea, 'first updated');
    root.querySelector<HTMLButtonElement>('.message-editor-save')!.click();
    fixture.detectChanges();
    expect(messageService.editMessage).toHaveBeenCalledTimes(1);

    // Open the editor on the second message while the first save is in flight.
    triggerForRow(root, '13').click();
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('.message-menu-item.edit-item')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const secondTextarea = root.querySelector<HTMLTextAreaElement>('.message-editor-input')!;
    setEditDraft(secondTextarea, 'second draft');

    pending.next({ id: 11, content: 'first updated', type: 'TEXT', editedAt: '2026-01-01T11:30:00' });
    pending.complete();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.chatMessages().find(m => m.id === 11)?.content).toBe('first updated');
    expect(component.editingMessageId()).toBe(13);
    const editor = root.querySelector<HTMLTextAreaElement>('.message-editor-input');
    expect(editor).toBeTruthy();
    expect(editor!.value).toBe('second draft');
    expect(component.chatMessages().find(m => m.id === 13)?.content).toBe('second');
  });

  it('saving an untouched draft does not call the service and closes the editor', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);

    openEditEditor(root);
    root.querySelector<HTMLButtonElement>('.message-editor-save')!.click();
    fixture.detectChanges();

    expect(messageService.editMessage).not.toHaveBeenCalled();
    expect(root.querySelector('.message-editor')).toBeNull();
    expect(component.chatMessages().find(m => m.id === 11)?.content).toBe('mine');
    expect(component.chatMessages().find(m => m.id === 11)?.editedAt).toBeUndefined();
  });

  it('flips the menu for own TEXT and own IMAGE (Pin+Delete) at 80px space below, but not for received Pin-only, and for all at 10', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openConversation(root, 'Ada Lovelace');
    component.selectedChat.set({ ...CHATS[0], senderId: 'current-user', recipientId: 'other-user' });
    component.chatMessages.set([
      { ...OWN_MESSAGE },
      { id: 21, senderId: 'current-user', recipientId: 'other-user', type: 'IMAGE', state: 'SEEN', createdAt: OWN_MESSAGE.createdAt } as any,
      { ...OTHER_MESSAGE },
    ]);
    fixture.detectChanges();

    const stream = root.querySelector('.message-stream') as HTMLElement;
    const rect = (top: number, bottom: number) => () => ({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;

    // spaceBelow = 80, spaceAbove = 100.
    stream.getBoundingClientRect = rect(0, 200);
    let bubble = root.querySelector('.message-row[data-message-id="11"] .message-bubble') as HTMLElement;
    bubble.getBoundingClientRect = rect(100, 120);
    triggerForRow(root, '11').click();
    fixture.detectChanges();
    expect(root.querySelector('.message-menu')?.classList.contains('menu-above')).toBe(true);
    (component as any).closeMessageMenu();
    fixture.detectChanges();

    bubble = root.querySelector('.message-row[data-message-id="21"] .message-bubble') as HTMLElement;
    bubble.getBoundingClientRect = rect(100, 120);
    triggerForRow(root, '21').click();
    fixture.detectChanges();
    expect(root.querySelector('.message-menu')?.classList.contains('menu-above')).toBe(true);
    (component as any).closeMessageMenu();
    fixture.detectChanges();

    // Received menu is Pin-only (~52px), so 80px below is enough.
    bubble = root.querySelector('.message-row[data-message-id="12"] .message-bubble') as HTMLElement;
    bubble.getBoundingClientRect = rect(100, 120);
    triggerForRow(root, '12').click();
    fixture.detectChanges();
    expect(root.querySelector('.message-menu')?.classList.contains('menu-above')).toBe(false);
    (component as any).closeMessageMenu();
    fixture.detectChanges();

    // spaceBelow = 10 flips for both types.
    bubble = root.querySelector('.message-row[data-message-id="11"] .message-bubble') as HTMLElement;
    bubble.getBoundingClientRect = rect(150, 190);
    triggerForRow(root, '11').click();
    fixture.detectChanges();
    expect(root.querySelector('.message-menu')?.classList.contains('menu-above')).toBe(true);
    (component as any).closeMessageMenu();
    fixture.detectChanges();

    bubble = root.querySelector('.message-row[data-message-id="21"] .message-bubble') as HTMLElement;
    bubble.getBoundingClientRect = rect(150, 190);
    triggerForRow(root, '21').click();
    fixture.detectChanges();
    expect(root.querySelector('.message-menu')?.classList.contains('menu-above')).toBe(true);
  });

  it('renders the pinned banner with a text snippet and hides it without a pin', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);
    expect(root.querySelector('.pinned-banner')).toBeNull();

    component.pinnedMessageId.set(11);
    fixture.detectChanges();
    const banner = root.querySelector('.pinned-banner');
    expect(banner).toBeTruthy();
    expect(normalize(banner!.querySelector('.pinned-label')?.textContent)).toBe('PINNED MESSAGE');
    expect(normalize(banner!.querySelector('.pinned-snippet')?.textContent)).toBe('mine');
    expect(banner!.querySelector('.pinned-jump')).toBeNull();

    component.pinnedMessageId.set(999);
    fixture.detectChanges();
    expect(root.querySelector('.pinned-banner')).toBeNull();
  });

  it('renders Attachment and Voice message snippets with kind icons for pinned media', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openConversation(root, 'Ada Lovelace');
    component.selectedChat.set({ ...CHATS[0], senderId: 'current-user', recipientId: 'other-user' });
    component.chatMessages.set([
      { id: 21, senderId: 'other-user', recipientId: 'current-user', type: 'IMAGE', state: 'SEEN', createdAt: OWN_MESSAGE.createdAt } as any,
      { id: 22, senderId: 'other-user', recipientId: 'current-user', type: 'AUDIO', state: 'SEEN', createdAt: OWN_MESSAGE.createdAt } as any,
    ]);
    fixture.detectChanges();

    component.pinnedMessageId.set(21);
    fixture.detectChanges();
    expect(normalize(root.querySelector('.pinned-snippet')?.textContent)).toBe('Attachment');
    expect(root.querySelector('.pinned-banner .pinned-icon .fa-image')).toBeTruthy();

    component.pinnedMessageId.set(22);
    fixture.detectChanges();
    expect(normalize(root.querySelector('.pinned-snippet')?.textContent)).toBe('Voice message');
    expect(root.querySelector('.pinned-banner .pinned-icon .fa-microphone')).toBeTruthy();
  });

  it('renders no banner element in an empty chat or a chat with messages but no pin, composer present', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openConversation(root, 'Ada Lovelace');
    component.selectedChat.set({ ...CHATS[0], senderId: 'current-user', recipientId: 'other-user' });
    component.chatMessages.set([]);
    fixture.detectChanges();
    expect(root.querySelector('.pinned-banner')).toBeNull();
    expect(root.querySelector('.composer .message-input')).toBeTruthy();

    component.chatMessages.set(
      Array.from({length: 40}, (_, i) => ({
        id: 100 + i, senderId: 'other-user', recipientId: 'current-user',
        content: `message ${i}`, type: 'TEXT', state: 'SEEN', createdAt: OWN_MESSAGE.createdAt,
      }) as any),
    );
    fixture.detectChanges();
    expect(root.querySelector('.pinned-banner')).toBeNull();
    expect(root.querySelectorAll('.message-row').length).toBe(40);
    expect(root.querySelector('.composer .message-input')).toBeTruthy();
  });

  it('anchors a received menu to the left and an own menu to the right', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);

    triggerForRow(root, '12').click();
    fixture.detectChanges();
    expect(root.querySelector('.message-row[data-message-id="12"] .message-menu')?.classList.contains('menu-left')).toBe(true);
    (component as any).closeMessageMenu();
    fixture.detectChanges();

    triggerForRow(root, '11').click();
    fixture.detectChanges();
    expect(root.querySelector('.message-row[data-message-id="11"] .message-menu')?.classList.contains('menu-left')).toBe(false);
  });

  it('opening and closing the menu preserves the stream scroll position exactly', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);
    const stream = root.querySelector('.message-stream') as HTMLElement;
    Object.defineProperty(stream, 'scrollHeight', {configurable: true, get: () => 9999});
    stream.scrollTop = 123;
    fixture.detectChanges();
    expect(stream.scrollTop).toBe(123);

    messageTrigger(root).click();
    fixture.detectChanges();
    expect(stream.scrollTop).toBe(123);

    messageTrigger(root).click();
    fixture.detectChanges();
    expect(stream.scrollTop).toBe(123);
  });

  it('marks image bubbles has-media and leaves text bubbles unmarked', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openConversation(root, 'Ada Lovelace');
    component.selectedChat.set({ ...CHATS[0], senderId: 'current-user', recipientId: 'other-user' });
    component.chatMessages.set([
      { id: 31, senderId: 'current-user', recipientId: 'other-user', type: 'IMAGE', media: 'abc', state: 'SEEN', createdAt: OWN_MESSAGE.createdAt } as any,
      { id: 32, senderId: 'other-user', recipientId: 'current-user', type: 'IMAGE', media: 'def', state: 'SEEN', createdAt: OWN_MESSAGE.createdAt } as any,
      { ...OWN_MESSAGE },
    ]);
    fixture.detectChanges();
    expect(root.querySelector('.message-row[data-message-id="31"] .message-bubble')?.classList.contains('has-media')).toBe(true);
    expect(root.querySelector('.message-row[data-message-id="32"] .message-bubble')?.classList.contains('has-media')).toBe(true);
    expect(root.querySelector('.message-row[data-message-id="11"] .message-bubble')?.classList.contains('has-media')).toBe(false);
  });

  it('banner click scrolls to and highlights the pinned message', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);
    component.pinnedMessageId.set(12);
    fixture.detectChanges();
    const scrollIntoView = vi.fn();
    (HTMLElement.prototype as any).scrollIntoView = scrollIntoView;

    root.querySelector<HTMLButtonElement>('.pinned-banner')!.click();
    fixture.detectChanges();

    expect(scrollIntoView).toHaveBeenCalled();
    expect(root.querySelector('.message-row[data-message-id="12"] .message-bubble')?.classList.contains('pinned-highlight')).toBe(true);
  });

  it('opens another chat at its newest message right after a pinned-message jump', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);
    component.pinnedMessageId.set(12);
    fixture.detectChanges();
    (HTMLElement.prototype as any).scrollIntoView = vi.fn();
    root.querySelector<HTMLButtonElement>('.pinned-banner')!.click();

    const stream = root.querySelector('.message-stream') as HTMLElement;
    Object.defineProperty(stream, 'scrollHeight', {configurable: true, get: () => 9999});
    stream.scrollTop = 0;
    openConversation(root, 'Alan Turing');

    expect(stream.scrollTop).toBe(9999);
  });

  it('own menu shows Unpin when pinned and Pin otherwise; pin click calls API and applies response', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);

    triggerForRow(root, '11').click();
    fixture.detectChanges();
    expect(normalize(root.querySelector('.message-row[data-message-id="11"] .pin-item')?.textContent)).toBe('Pin');
    root.querySelector<HTMLButtonElement>('.message-row[data-message-id="11"] .pin-item')!.click();
    fixture.detectChanges();
    expect(messageService.pinMessage).toHaveBeenCalledWith({ messageId: 11 });
    expect(component.pinnedMessageId()).toBe(11);
    expect(root.querySelector('.pinned-banner')).toBeTruthy();

    triggerForRow(root, '11').click();
    fixture.detectChanges();
    expect(normalize(root.querySelector('.message-row[data-message-id="11"] .pin-item')?.textContent)).toBe('Unpin');
    root.querySelector<HTMLButtonElement>('.message-row[data-message-id="11"] .pin-item')!.click();
    fixture.detectChanges();
    expect(messageService.unpinMessage).toHaveBeenCalledWith({ messageId: 11 });
    expect(component.pinnedMessageId()).toBeNull();
    expect(root.querySelector('.pinned-banner')).toBeNull();
  });

  it('received menu pin click pins the received message', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);

    triggerForRow(root, '12').click();
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('.message-row[data-message-id="12"] .pin-item')!.click();
    fixture.detectChanges();

    expect(messageService.pinMessage).toHaveBeenCalledWith({ messageId: 12 });
    expect(component.pinnedMessageId()).toBe(12);
    expect(normalize(root.querySelector('.pinned-snippet')?.textContent)).toBe('theirs');
  });

  it('WS PIN and UNPIN update the banner, DELETED of pinned clears it, and EDIT of pinned updates the snippet', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    openChatWithMessages(root);
    const handle = (component as any).handleNotification.bind(component);

    handle({ type: 'PIN', chatId: 'chat-1', messageId: 11, pinnedMessageId: 11, senderId: 'other-user', recipientId: 'current-user' });
    fixture.detectChanges();
    expect(component.pinnedMessageId()).toBe(11);
    expect(normalize(root.querySelector('.pinned-snippet')?.textContent)).toBe('mine');

    handle({
      type: 'EDIT', chatId: 'chat-1', messageId: 11, senderId: 'current-user', recipientId: 'other-user',
      content: 'mine edited', editedAt: '2026-01-01T12:00:00',
    });
    fixture.detectChanges();
    expect(normalize(root.querySelector('.pinned-snippet')?.textContent)).toBe('mine edited');

    handle({ type: 'UNPIN', chatId: 'chat-1', messageId: 11, pinnedMessageId: null, senderId: 'other-user', recipientId: 'current-user' });
    fixture.detectChanges();
    expect(component.pinnedMessageId()).toBeNull();
    expect(root.querySelector('.pinned-banner')).toBeNull();

    handle({ type: 'PIN', chatId: 'chat-1', messageId: 12, pinnedMessageId: 12, senderId: 'current-user', recipientId: 'other-user' });
    fixture.detectChanges();
    expect(component.pinnedMessageId()).toBe(12);
    handle({ type: 'DELETED', chatId: 'chat-1', messageId: 12, senderId: 'other-user', recipientId: 'current-user' });
    fixture.detectChanges();
    expect(component.pinnedMessageId()).toBeNull();
    expect(root.querySelector('.pinned-banner')).toBeNull();
  });

  it('seeds pinnedMessageId from the selected ChatResponse on open', () => {
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    component.chats.set([{ ...CHATS[0], senderId: 'current-user', recipientId: 'other-user', pinnedMessageId: 11 } as any, { ...CHATS[1] }]);
    fixture.detectChanges();
    component.chatMessages.set([{ ...OWN_MESSAGE }]);
    openConversation(root, 'Ada Lovelace');
    expect(component.pinnedMessageId()).toBe(11);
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

  describe('on phones', () => {
    const TEXT_MESSAGE: any = {
      id: 31, senderId: 'other-user', recipientId: 'current-user', type: 'TEXT',
      content: 'Hello', state: 'SENT', createdAt: '2026-01-01T10:00:00',
    };
    let root: HTMLElement;
    let startLength: number;

    beforeEach(async () => {
      stubViewerDom({ width: 390, height: 700 });
      root = fixture.nativeElement;
      document.body.appendChild(root);
      await resize(true);
      // Drops the forward entries of earlier tests, so that the length can be compared.
      history.pushState(null, '');
      startLength = history.length;
    });

    afterEach(async () => {
      // Leaves no phone entry behind for the next test.
      await resize(false);
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
      root.remove();
    });

    async function settle(): Promise<void> {
      for (let i = 0; i < 3; i++) {
        fixture.detectChanges();
        await fixture.whenStable();
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      fixture.detectChanges();
    }

    async function resize(phone: boolean): Promise<void> {
      isPhone = phone;
      phoneQuery.dispatchEvent(new Event('change'));
      await settle();
    }

    async function open(name: string): Promise<void> {
      openConversation(root, name);
      await settle();
    }

    async function browserBack(): Promise<void> {
      history.back();
      await settle();
    }

    const screens = () => history.state?.swiftChatScreens ?? [];
    const chatPanel = () => root.querySelector('.chat-panel');
    const backButton = () => root.querySelector<HTMLButtonElement>('.back-button');
    const row = (id: string) => root.querySelector<HTMLElement>(`[data-chat-id="${id}"]`);

    it('opens a chat with a back button, focuses its name and adds one history entry', async () => {
      await open('Ada Lovelace');

      expect(chatPanel()).not.toBeNull();
      expect(backButton()).not.toBeNull();
      expect(document.activeElement).toBe(root.querySelector('.chat-header h2'));
      expect(screens()).toEqual(['chat:chat-1']);
      expect(history.length).toBe(startLength + 1);
    });

    it('returns to the list with the back button, focuses the row and takes the entry back', async () => {
      await open('Alan Turing');
      backButton()!.click();
      await settle();

      expect(chatPanel()).toBeNull();
      expect(component.selectedChat().id).toBeUndefined();
      expect(document.activeElement).toBe(row('chat-2'));
      expect(screens()).toEqual([]);
    });

    it('returns to the list with the browser Back, and does not reopen the chat with Forward', async () => {
      await open('Alan Turing');
      await browserBack();

      expect(chatPanel()).toBeNull();
      expect(document.activeElement).toBe(row('chat-2'));

      const seen = vi.spyOn(messageService, 'setMessagesToSeen');
      history.forward();
      await settle();

      expect(component.selectedChat().id).toBeUndefined();
      expect(seen).not.toHaveBeenCalled();
      expect(screens()).toEqual([]);
    });

    describe('after a reload', () => {
      let stored: Map<string, string>;
      // What the browser lists: the entries of this origin around the current one.
      let entries: { key: string; index: number }[];
      let current: number;

      beforeEach(() => {
        stored = new Map();
        vi.stubGlobal('sessionStorage', {
          getItem: (key: string) => stored.get(key) ?? null,
          setItem: (key: string, value: string) => stored.set(key, value),
          removeItem: (key: string) => stored.delete(key),
        });
        vi.stubGlobal('navigation', {
          entries: () => entries,
          get currentEntry() { return entries[current]; },
        });
        entries = [{ key: 'list', index: 0 }];
        current = 0;
      });

      /** Starts the app again on an entry whose state the sign-in redirect dropped. */
      async function reload(): Promise<void> {
        fixture.destroy();
        history.replaceState(null, '');
        fixture = TestBed.createComponent(Main);
        component = fixture.componentInstance;
        root = fixture.nativeElement;
        document.body.appendChild(root);
        await settle();
      }

      async function openWithDialog(): Promise<void> {
        await open('Ada Lovelace');
        (component as any).openDeleteConfirm(TEXT_MESSAGE);
        await settle();
        entries = ['list', 'chat', 'dialog'].map((key, index) => ({ key, index }));
        current = 2;
      }

      it.each([
        ['a chat', 1],
        ['a chat and a dialog', 2],
      ])('goes back to the list entry left under %s, once', async (_, depth) => {
        history.replaceState({ list: true }, '');
        await openWithDialog();
        if (depth === 1) {
          await browserBack();
          entries = entries.slice(0, 2);
          current = 1;
        }
        const go = vi.spyOn(history, 'go');
        const seen = vi.spyOn(messageService, 'setMessagesToSeen');
        await reload();

        expect(go).toHaveBeenCalledExactlyOnceWith(-depth);
        expect(history.state.list).toBe(true);
        expect(chatPanel()).toBeNull();
        expect(seen).not.toHaveBeenCalled();

        // A page load at the list entry must not go back further.
        current = 0;
        await reload();
        expect(go).toHaveBeenCalledTimes(1);
      });

      it('goes nowhere when the list entry is not listed, as in another tab or after another site', async () => {
        await openWithDialog();
        entries = [{ key: 'other', index: 0 }];
        current = 0;
        const go = vi.spyOn(history, 'go');
        await reload();

        expect(go).not.toHaveBeenCalled();
      });

      it('forgets the list entry once the list is showing again', async () => {
        await open('Ada Lovelace');
        expect(stored.size).toBe(1);
        await browserBack();
        expect(stored.size).toBe(0);
      });

      it('never opens a chat from an old entry without the Navigation API', async () => {
        history.replaceState({ list: true }, '');
        await openWithDialog();
        vi.stubGlobal('navigation', undefined);
        const seen = vi.spyOn(messageService, 'setMessagesToSeen');
        await reload();
        await browserBack();

        expect(chatPanel()).toBeNull();
        expect(seen).not.toHaveBeenCalled();
        expect(history.state.list).toBe(true);
      });
    });

    it('does not pile up history entries when chats are opened and closed repeatedly', async () => {
      for (const name of ['Ada Lovelace', 'Alan Turing', 'Ada Lovelace']) {
        await open(name);
        backButton()!.click();
        await settle();
        await open(name);
        await browserBack();
      }

      expect(history.length).toBe(startLength + 1);
      expect(screens()).toEqual([]);
    });

    it('opens the right chat when it is tapped before going back has finished', async () => {
      await open('Ada Lovelace');
      backButton()!.click();
      fixture.detectChanges();
      await open('Alan Turing');

      expect(component.selectedChat().id).toBe('chat-2');
      expect(screens()).toEqual(['chat:chat-2']);
      expect(history.length).toBe(startLength + 1);
    });

    it('counts messages as unread and does not mark them seen while the list is showing', async () => {
      await open('Ada Lovelace');
      await browserBack();
      const seen = vi.spyOn(messageService, 'setMessagesToSeen');

      (component as any).handleNotification({
        chatId: 'chat-1', type: 'MESSAGE', messageType: 'TEXT', content: 'New', senderId: 'other-user', messageId: 90,
      });
      await settle();

      expect(seen).not.toHaveBeenCalled();
      expect(component.chatMessages()).toEqual([]);
      expect(normalize(row('chat-1')!.querySelector('.unread-count')?.textContent)).toBe('1');

      await open('Ada Lovelace');
      expect(seen).toHaveBeenCalledExactlyOnceWith({ chatId: 'chat-1' });
      expect(component.chats()[0].unreadCount).toBe(0);
    });

    it('stops a recording, an edit and an open menu when leaving, and keeps the draft', async () => {
      // The emoji picker reads it, and jsdom has none here.
      vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
      await open('Ada Lovelace');
      const cancelRecording = vi.spyOn(component as any, 'cancelRecording');
      component.messageContent = 'draft';
      component.editingMessageId.set(31);
      component.openMenuMessageId.set(31);
      component.showEmojis.set(true);

      await browserBack();

      expect(cancelRecording).toHaveBeenCalled();
      expect(component.editingMessageId()).toBeNull();
      expect(component.openMenuMessageId()).toBeNull();
      expect(component.showEmojis()).toBe(false);
      expect(component.messageContent).toBe('draft');
    });

    it('updates the preview of a message whose response arrives after going back', async () => {
      const response = new Subject<any>();
      messageService.saveMessage.mockImplementationOnce(() => response);
      await open('Ada Lovelace');
      component.messageContent = 'On my way';
      (component as any).sendMessage();
      await browserBack();
      response.next({ id: 77 });
      await settle();

      expect(row('chat-1')!.textContent).toContain('On my way');
      expect(component.chatMessages()).toEqual([]);
      expect(component.selectedChat()).toEqual({});
      expect(component.messageContent).toBe('');
    });

    it('opens the taller phone menu above when it does not fit below', async () => {
      await open('Ada Lovelace');
      component.chatMessages.set([{ ...OWN_MESSAGE }]);
      component.selectedChat.update(chat => ({ ...chat, senderId: 'current-user' }));
      await settle();
      const rect = (top: number, bottom: number) => () => ({ top, bottom }) as DOMRect;
      root.querySelector('.message-stream')!.getBoundingClientRect = rect(0, 600);
      const bubble = root.querySelector('.message-bubble')!;

      for (const [spaceBelow, above] of [[169, true], [170, false]] as const) {
        bubble.getBoundingClientRect = rect(380, 600 - spaceBelow);
        triggerForRow(root, String(OWN_MESSAGE.id)).click();
        expect(component.menuAbove()).toBe(above);
        (component as any).closeMessageMenu();
      }
    });

    it('closes the image viewer, then the chat, with the browser Back', async () => {
      await open('Ada Lovelace');
      component.chatMessages.set([{ ...TEXT_MESSAGE, id: 41, type: 'IMAGE', media: btoa('image') }]);
      await settle();
      const image = root.querySelector<HTMLImageElement>('.message-image-button img')!;
      Object.defineProperties(image, { naturalWidth: { value: 800 }, naturalHeight: { value: 600 } });
      image.dispatchEvent(new Event('load'));
      root.querySelector<HTMLButtonElement>('.message-image-button')!.click();
      await settle();
      expect(root.querySelector('dialog.viewer')).not.toBeNull();

      await browserBack();
      expect(root.querySelector('dialog.viewer')).toBeNull();
      expect(chatPanel()).not.toBeNull();

      await browserBack();
      expect(chatPanel()).toBeNull();
    });

    it('closes the delete dialog with the browser Back, or takes its entry back when cancelled', async () => {
      await open('Ada Lovelace');
      (component as any).openDeleteConfirm(TEXT_MESSAGE);
      await settle();
      await browserBack();
      expect(component.deleteCandidate()).toBeNull();
      expect(chatPanel()).not.toBeNull();

      (component as any).openDeleteConfirm(TEXT_MESSAGE);
      await settle();
      (component as any).cancelDelete();
      await settle();
      expect(screens()).toEqual(['chat:chat-1']);
    });

    it('closes the contact list with the browser Back, and returns to the list from a new chat', async () => {
      const newChat = () => root.querySelector<HTMLButtonElement>('.new-chat-button')!;
      newChat().click();
      await settle();
      await browserBack();
      expect(component.selectedChat().id).toBeUndefined();
      expect(newChat()).not.toBeNull();
      expect(document.activeElement).toBe(newChat());

      newChat().click();
      await settle();
      await open('Katherine Johnson');
      expect(screens()).toEqual(['chat:created-chat']);
      expect(history.length).toBe(startLength + 1);

      await browserBack();
      expect(chatPanel()).toBeNull();
      expect(newChat()).not.toBeNull();
    });

    it('does not open a new chat whose response arrives after the contact list was closed', async () => {
      const response = new Subject<any>();
      chatService.createChat.mockImplementationOnce(() => response);
      root.querySelector<HTMLButtonElement>('.new-chat-button')!.click();
      await settle();
      openConversation(root, 'Katherine Johnson');
      await browserBack();
      response.next({ response: 'created-chat' });
      await settle();

      expect(chatPanel()).toBeNull();
    });

    it('keeps the open chat when the window crosses the phone width in both directions', async () => {
      await open('Ada Lovelace');
      const panel = chatPanel();
      component.messageContent = 'draft';

      await resize(false);
      expect(document.activeElement).toBe(root.querySelector('.chat-header h2'));
      await resize(true);
      backButton()!.focus();
      await resize(false);
      expect(document.activeElement).toBe(root.querySelector('.chat-header h2'));
      expect(chatPanel()).toBe(panel);
      expect(backButton()).toBeNull();
      expect(screens()).toEqual([]);

      row('chat-1')!.focus();
      await resize(true);
      expect(chatPanel()).toBe(panel);
      expect(backButton()).not.toBeNull();
      expect(document.activeElement).toBe(root.querySelector('.chat-header h2'));
      expect(screens()).toEqual(['chat:chat-1']);
      expect(component.messageContent).toBe('draft');
      expect(history.length).toBe(startLength + 1);

      await browserBack();
      expect(chatPanel()).toBeNull();
    });

    it('adds no history entry and no back button in wider windows', async () => {
      await resize(false);
      await open('Ada Lovelace');

      expect(backButton()).toBeNull();
      expect(screens()).toEqual([]);
      expect(history.length).toBe(startLength);
    });

    it('shows whole previews on phones and shortened ones in wider windows', async () => {
      const lastMessage = 'A message longer than twenty characters';
      component.chats.update(chats => [{ ...chats[0], lastMessage }, ...chats.slice(1)]);
      await settle();
      expect(row('chat-1')!.textContent).toContain(lastMessage);

      await resize(false);
      expect(row('chat-1')!.textContent).toContain('A message longer ...');
    });
  });

  describe('image viewer', () => {
    const image = (id: number, own = false): any => ({
      id,
      senderId: own ? 'current-user' : 'other-user',
      recipientId: own ? 'other-user' : 'current-user',
      type: 'IMAGE',
      media: btoa(`image ${id}`),
      state: 'SEEN',
      createdAt: '2026-01-01T10:00:00',
    });
    let root: HTMLElement;

    beforeEach(async () => {
      stubViewerDom({ width: 800, height: 600 });
      root = fixture.nativeElement;
      document.body.appendChild(root);
      openChatWithMessages(root);
      component.chatMessages.set([{ ...OWN_MESSAGE }, image(41), image(42, true), image(43)]);
      await settle();
      [41, 42, 43].forEach(id => load(id));
      await settle();
    });

    afterEach(() => root.remove());

    async function settle(): Promise<void> {
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise(resolve => setTimeout(resolve, 0));
      fixture.detectChanges();
    }

    const chatImage = (id: number) =>
      root.querySelector<HTMLImageElement>(`[data-message-id="${id}"] .message-media`)!;
    const chatButton = (id: number) =>
      root.querySelector<HTMLButtonElement>(`[data-message-id="${id}"] .message-image-button`);
    const dialog = () => root.querySelector<HTMLDialogElement>('dialog.viewer');
    const text = (selector: string) => normalize(dialog()!.querySelector(selector)?.textContent);

    function load(id: number): void {
      Object.defineProperties(chatImage(id), {
        naturalWidth: { value: 1600, configurable: true },
        naturalHeight: { value: 900, configurable: true },
      });
      chatImage(id).dispatchEvent(new Event('load'));
    }

    async function open(id: number): Promise<void> {
      chatButton(id)!.focus();
      chatButton(id)!.click();
      await settle();
    }

    it('names the chat image buttons after their sender and time', () => {
      expect(chatButton(41)!.getAttribute('aria-label')).toBe('Open image from Ada Lovelace, 1 Jan 2026, 10:00');
      expect(chatButton(42)!.getAttribute('aria-label')).toBe('Open your image, 1 Jan 2026, 10:00');
    });

    it('opens received and own images with the right sender', async () => {
      await open(41);
      expect(dialog()!.open).toBe(true);
      expect(text('.viewer-sender')).toBe('Ada Lovelace');
      expect(text('.viewer-counter')).toBe('1 of 3');
      dialog()!.close();
      await settle();

      await open(42);
      expect(text('.viewer-sender')).toBe('You');
      expect(text('.viewer-counter')).toBe('2 of 3');
    });

    it('moves focus to the close button and back to the image that opened it', async () => {
      await open(42);
      expect(document.activeElement?.classList).toContain('viewer-close');

      dialog()!.querySelector<HTMLButtonElement>('.viewer-close')!.click();
      await settle();

      expect(dialog()).toBeNull();
      expect(document.activeElement).toBe(chatButton(42));
    });

    it('does not make failed attachments clickable and skips them', async () => {
      chatImage(42).dispatchEvent(new Event('error'));
      component.chatMessages.update(messages => [...messages, image(44)]);
      await settle();
      chatImage(44).dispatchEvent(new Event('error'));
      await settle();
      expect(chatButton(44)).toBeNull();
      expect(chatImage(44).getAttribute('alt')).toBe('Shared attachment');

      await open(43);
      expect(text('.viewer-counter')).toBe('3 of 3');
      expect(dialog()!.querySelector('.viewer-arrow.next')).toBeNull();
    });

    it('does not count an attachment before it has loaded', async () => {
      component.chatMessages.update(messages => [...messages, image(44)]);
      await open(43);
      expect(text('.viewer-counter')).toBe('3 of 3');

      load(44);
      await settle();
      expect(text('.viewer-counter')).toBe('3 of 4');
      expect(dialog()!.querySelector('.viewer-arrow.next')).toBeTruthy();
    });

    it('closes when the open image is deleted and focuses the conversation', async () => {
      await open(42);
      (component as any).handleNotification({ type: 'DELETED', chatId: 'chat-1', messageId: 42 });
      await settle();

      expect(dialog()).toBeNull();
      expect(document.activeElement).toBe(root.querySelector('.message-stream'));
    });

    it('stays on the open image when another one is deleted or messages are marked seen', async () => {
      await open(42);
      (component as any).handleNotification({ type: 'DELETED', chatId: 'chat-1', messageId: 41 });
      (component as any).handleNotification({ type: 'SEEN', chatId: 'chat-1' });
      await settle();

      expect(text('.viewer-sender')).toBe('You');
      expect(text('.viewer-counter')).toBe('1 of 2');
    });

    it('closes and drops the old messages when the chat changes, before the new ones load', async () => {
      const pending = new Subject<any>();
      const request = vi.spyOn(messageService, 'getMessagesByChatId').mockReturnValue(pending);
      await open(41);
      openConversation(root, 'Alan Turing');
      await settle();
      expect(dialog()).toBeNull();
      expect(root.querySelectorAll('.message-row')).toHaveLength(0);

      pending.next([image(51)]);
      await settle();
      expect(chatButton(51)!.getAttribute('aria-label')).toContain('Alan Turing');
      request.mockRestore();
    });

    it('keeps the messages when the same chat is selected again', async () => {
      const request = vi.spyOn(messageService, 'getMessagesByChatId').mockReturnValue(new Subject<any>());
      openConversation(root, 'Ada Lovelace');
      await settle();
      expect(chatButton(41)).toBeTruthy();
      request.mockRestore();
    });

    it('ignores a slow response for a chat that is no longer open', async () => {
      const slow = new Subject<any>();
      const request = vi.spyOn(messageService, 'getMessagesByChatId').mockReturnValueOnce(slow);
      openConversation(root, 'Alan Turing');
      openConversation(root, 'Ada Lovelace');
      slow.next([image(51)]);
      await settle();
      expect(chatButton(51)).toBeNull();
      request.mockRestore();
    });

    it('does not reopen from a held Enter after closing', () => {
      const press = (repeat: boolean) => {
        const event = new KeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, cancelable: true });
        chatButton(41)!.dispatchEvent(event);
        return event.defaultPrevented;
      };
      expect(press(true)).toBe(true);
      expect(press(false)).toBe(false);
    });

    it('does not re-render the conversation while the pointer hovers or pans', async () => {
      await open(41);
      const stage = dialog()!.querySelector<HTMLElement>('.viewer-stage')!;
      const move = (type: string, x: number, buttons: number) => stage.dispatchEvent(new PointerEvent(type, {
        bubbles: true, pointerType: 'mouse', button: 0, buttons, clientX: x, clientY: 100,
      }));
      const rendered = vi.spyOn(component as any, 'imageButtonLabel');

      move('pointermove', 100, 0);
      await fixture.whenStable();
      expect(rendered).not.toHaveBeenCalled();

      move('pointerdown', 100, 1);
      await fixture.whenStable();
      rendered.mockClear();
      move('pointermove', 150, 1);
      move('pointermove', 180, 1);
      await fixture.whenStable();
      expect(stage.classList).toContain('dragging');
      expect(rendered).not.toHaveBeenCalled();
    });

    it('keeps Escape in the viewer away from an open message editor', async () => {
      (component as any).startEdit(OWN_MESSAGE);
      await settle();
      await open(41);

      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle();

      expect(component.editingMessageId()).toBe(11);
    });
  });
});
