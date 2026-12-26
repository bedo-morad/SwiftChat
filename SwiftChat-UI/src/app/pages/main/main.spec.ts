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
