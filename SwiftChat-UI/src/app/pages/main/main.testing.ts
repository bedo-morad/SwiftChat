import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { categories } from '@ctrl/ngx-emoji-mart/ngx-emoji';
import SockJS from 'sockjs-client';
import { vi } from 'vitest';

import { FakeSocket } from '../../chat/fake-socket.testing';
import { ChatResponse } from '../../services/models/chat-response';
import { MessageResponse } from '../../services/models/message-response';
import { ChatService } from '../../services/services/chat.service';
import { MessageService } from '../../services/services/message.service';
import { UserService } from '../../services/services/user.service';
import { KeycloakService } from '../../utils/keycloak/keycloak-service';
import { ToastService } from '../../utils/toast/toast-service';
import { stubChatApi, stubKeycloak, stubMessageApi, stubUserApi } from './api-stubs.testing';
import { FakeHistory } from './browser-history.testing';
import { stubViewerDom } from './message-list/image-viewer/image-viewer.testing';
import { Main } from './main';
import { ADA, ALAN, Incoming, KATHERINE, ME, mine, theirs } from './test-data.testing';
import { FakeMicrophone, stubVoiceApis } from './voice.testing';

export interface PageOptions {
  chats?: ChatResponse[];
  /** The messages of each chat, by chat id. */
  messages?: Record<string, MessageResponse[]>;
  /** Set to false to leave the live connection to the test. */
  connected?: boolean;
  phone?: boolean;
}

/**
 * The main page as a user sees it. State gets in only through the API stubs, live events
 * and the browser stand-ins here, so tests do not depend on how the page is built.
 */
export class MainPage {
  readonly chatApi: ReturnType<typeof stubChatApi>;
  readonly messageApi: ReturnType<typeof stubMessageApi>;
  readonly userApi = stubUserApi([KATHERINE]);
  readonly toast = { error: vi.fn<ToastService['error']>() };
  readonly keycloak = stubKeycloak(ME);
  readonly microphone = new FakeMicrophone();
  readonly history = new FakeHistory();
  /** Every live connection so far, oldest first. */
  readonly sockets = FakeSocket.opened;
  private readonly phoneQuery;
  private fixture!: ComponentFixture<Main>;

  constructor({
    chats = [ADA, ALAN],
    messages = { 'chat-1': [mine(11, 'mine'), theirs(12, 'theirs')] },
    phone = false,
  }: PageOptions) {
    this.phoneQuery = Object.assign(new EventTarget(), { matches: phone });
    this.chatApi = stubChatApi(chats);
    this.messageApi = stubMessageApi(messages);
  }

  /** Puts the stand-ins in place, then opens the page. */
  async start(connected: boolean): Promise<void> {
    vi.useFakeTimers({ now: new Date(2026, 0, 2, 12, 0) });
    stubViewerDom({ width: 800, height: 600 });
    HTMLElement.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal('matchMedia', () => this.phoneQuery);
    vi.stubGlobal('history', this.history);
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
    stubVoiceApis(this.microphone);
    // Rendering all emojis takes seconds on a busy computer.
    categories.forEach(category => category.emojis?.splice(10));
    this.sockets.length = 0;
    vi.mocked(SockJS).mockImplementation(function (url: string) {
      return new FakeSocket(url) as unknown as WebSocket;
    });

    TestBed.configureTestingModule({
      providers: [
        { provide: ChatService, useValue: this.chatApi },
        { provide: MessageService, useValue: this.messageApi },
        { provide: UserService, useValue: this.userApi },
        { provide: KeycloakService, useValue: this.keycloak },
        { provide: ToastService, useValue: this.toast },
      ],
    });
    this.fixture = TestBed.createComponent(Main);
    await this.settle();
    if (connected) {
      this.sockets[0].accept();
    }
  }

  close(): void {
    this.fixture.destroy();
  }

  /** Loads the page again on the same history entry. */
  async reload(): Promise<void> {
    this.close();
    this.fixture = TestBed.createComponent(Main);
    await this.settle();
  }

  /** Lets time pass and renders. As in the app, a view that was not told of a change stays as it is. */
  async settle(ms = 0): Promise<void> {
    await vi.advanceTimersByTimeAsync(ms);
    TestBed.inject(ApplicationRef).tick();
    await vi.advanceTimersByTimeAsync(0);
  }

  // Finding things

  find<T extends HTMLElement = HTMLElement>(selector: string): T | null {
    return (this.fixture.nativeElement as HTMLElement).querySelector<T>(selector);
  }

  get<T extends HTMLElement = HTMLElement>(selector: string): T {
    return existing(this.find<T>(selector), selector);
  }

  all<T extends HTMLElement = HTMLElement>(selector: string): T[] {
    return Array.from((this.fixture.nativeElement as HTMLElement).querySelectorAll<T>(selector));
  }

  text(selector: string): string {
    return textOf(this.find(selector));
  }

  /** Finds a button by what it is called: its label, or else its text. */
  findButton(name: string): HTMLButtonElement | undefined {
    return this.all<HTMLButtonElement>('button')
      .find(button => (button.getAttribute('aria-label') ?? textOf(button)) === name);
  }

  button(name: string): HTMLButtonElement {
    return existing(this.findButton(name), `button "${name}"`);
  }

  // Using the page

  async click(target: HTMLElement | string): Promise<void> {
    (typeof target === 'string' ? this.button(target) : target).click();
    await this.settle();
  }

  /** Presses a key where the focus is, or in the given element. Returns the event. */
  async press(key: string, target: Element = document.activeElement!, init: KeyboardEventInit = {}): Promise<KeyboardEvent> {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    await this.settle();
    return event;
  }

  async type(text: string, box: HTMLInputElement | HTMLTextAreaElement = this.messageBox): Promise<void> {
    box.value = text;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await this.settle();
  }

  // Chat list

  get chatNames(): string[] {
    return this.all('.conversation-row .row-name').map(textOf);
  }

  chatRow(name: string): HTMLButtonElement {
    const row = this.all<HTMLButtonElement>('.conversation-row').find(each => textOf(each.querySelector('.row-name')) === name);
    return existing(row, `chat "${name}"`);
  }

  preview(name: string): string {
    return textOf(this.chatRow(name).querySelector('.row-preview'));
  }

  listTime(name: string): string {
    return textOf(this.chatRow(name).querySelector('time'));
  }

  /** The number on the unread badge, or '' without one. */
  unread(name: string): string {
    return textOf(this.chatRow(name).querySelector('.unread-count'));
  }

  filter(name: string): HTMLButtonElement {
    return existing(this.all<HTMLButtonElement>('.filter-chip').find(chip => textOf(chip).startsWith(name)), `filter "${name}"`);
  }

  /** Clicks a chat, or a person in the contact list. */
  async openChat(name: string): Promise<void> {
    await this.click(this.chatRow(name));
  }

  /** The name above the conversation, or '' when none is open. */
  get openChatName(): string {
    return this.text('.chat-header h2');
  }

  /** The chats that were marked as seen, oldest first. */
  get seenRequests(): string[] {
    return this.messageApi.setMessagesToSeen.mock.calls.map(([params]) => params.chatId);
  }

  // Conversation

  /** The conversation from top to bottom. Media is listed as "[image]" and "[voice]". */
  get messages(): string[] {
    return this.all('.message-row:not(.typing-row)').map(row =>
      row.querySelector('.message-media') ? '[image]'
        : row.querySelector('app-voice-bubble') ? '[voice]'
          : row.querySelector('.message-editor') ? '[editor]'
            : textOf(row.querySelector('.message-content')));
  }

  /** Finds a message by its text, or by its id when it has none. */
  message(textOrId: string | number): HTMLElement {
    const row = this.all('.message-row').find(each => typeof textOrId === 'number'
      ? each.dataset['messageId'] === `${textOrId}`
      : textOf(each.querySelector('.message-content')) === textOrId);
    return existing(row, `message "${textOrId}"`);
  }

  /** Opens the menu of a message, or closes it when it is open. */
  async toggleMenu(textOrId: string | number): Promise<void> {
    const trigger = this.message(textOrId).querySelector<HTMLButtonElement>('[aria-label="Message actions"]');
    await this.click(existing(trigger, `menu button of "${textOrId}"`));
  }

  get menuItems(): string[] {
    return this.all('[role="menuitem"]').map(textOf);
  }

  async choose(action: 'Edit' | 'Pin' | 'Unpin' | 'Delete', textOrId: string | number): Promise<void> {
    await this.toggleMenu(textOrId);
    const item = this.all('[role="menuitem"]').find(each => textOf(each) === action);
    await this.click(existing(item, `"${action}" in the menu`));
  }

  /** Deletes a message, including the question that comes first. */
  async deleteMessage(textOrId: string | number): Promise<void> {
    await this.choose('Delete', textOrId);
    await this.click(this.get('.delete-confirm'));
  }

  get editor(): HTMLTextAreaElement {
    return this.get<HTMLTextAreaElement>('[aria-label="Edit message"]');
  }

  /** The browser has loaded an attachment. */
  async imageLoads(id: number, width = 1600, height = 900): Promise<void> {
    const image = existing(this.message(id).querySelector('img'), `image of message ${id}`);
    Object.defineProperties(image, {
      naturalWidth: { value: width, configurable: true },
      naturalHeight: { value: height, configurable: true },
    });
    image.dispatchEvent(new Event('load'));
    await this.settle();
  }

  // Composer

  get messageBox(): HTMLInputElement {
    return this.get<HTMLInputElement>('[aria-label="Message"]');
  }

  async send(text: string): Promise<void> {
    await this.type(text);
    await this.click('Send message');
  }

  /** Picks a file without waiting for it to be read. */
  pickFile(file: File): HTMLInputElement {
    const input = this.get<HTMLInputElement>('input[type="file"]');
    Object.defineProperties(input, {
      files: { value: [file], configurable: true },
      value: { value: `C:\\fakepath\\${file.name}`, writable: true, configurable: true },
    });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return input;
  }

  async attach(file: File): Promise<void> {
    this.pickFile(file);
    await this.settle(10);
  }

  // The server, the browser and the window

  /** Delivers a live event on the newest connection. */
  async receive(event: Incoming): Promise<void> {
    this.sockets.at(-1)!.notify(JSON.stringify({ senderId: 'ada', recipientId: ME, chatName: 'Ada Lovelace', ...event }));
    await this.settle();
  }

  async receiveText(content: string, messageId: number, chatId = 'chat-1'): Promise<void> {
    await this.receive({ type: 'MESSAGE', messageType: 'TEXT', chatId, messageId, content });
  }

  /** The connection drops and comes back. */
  async reconnect(): Promise<void> {
    this.sockets.at(-1)!.drop();
    await this.settle(5000);
    this.sockets.at(-1)!.accept();
    await this.settle();
  }

  /** The chats that a typing signal was sent for, on any connection. */
  get typingSignals(): string[] {
    return this.sockets.flatMap(socket => socket.sent)
      .filter(frame => frame.includes('destination:/app/typing'))
      .map(frame => JSON.parse(frame.slice(frame.indexOf('{'), -1)).chatId);
  }

  async browserBack(): Promise<void> {
    this.history.back();
    await this.settle(10);
  }

  /** The user goes to another browser tab, or comes back. */
  async showTab(visible: boolean): Promise<void> {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(visible ? 'visible' : 'hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await this.settle();
  }

  async resize(phone: boolean): Promise<void> {
    this.phoneQuery.matches = phone;
    this.phoneQuery.dispatchEvent(new Event('change'));
    await this.settle();
  }
}

/** Opens the page. Call `closePage` after each test. */
export async function openPage(options: PageOptions = {}): Promise<MainPage> {
  const page = new MainPage(options);
  await page.start(options.connected ?? true);
  return page;
}

export function closePage(page: MainPage): void {
  page.close();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
}

export function textOf(element: Element | null | undefined): string {
  return (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function existing<T>(value: T | null | undefined, name: string): T {
  if (value == null) {
    throw new Error(`Not on the page: ${name}`);
  }
  return value;
}
