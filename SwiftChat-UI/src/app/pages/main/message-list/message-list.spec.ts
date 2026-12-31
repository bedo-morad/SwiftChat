import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ChatStore } from '../../../chat/chat-store/chat-store';
import { ShownMessage } from '../../../chat/chat-store/shown-message';
import { TypingTracker } from '../../../chat/typing-tracker';
import { MessageService } from '../../../services/services/message.service';
import { KeycloakService } from '../../../utils/keycloak/keycloak-service';
import { stubKeycloak } from '../api-stubs.testing';
import { END, place, scrollUp } from '../layout.testing';
import { PhoneNavigation } from '../phone-navigation';
import { ADA, ME, mine, myImage, theirs } from '../test-data.testing';
import { stubViewerDom } from './image-viewer/image-viewer.testing';
import { MessageList } from './message-list';

/** When it scrolls, which is hard to see from outside. The rest is in the specs of the main page. */
describe('MessageList', () => {
  const messages = signal<ShownMessage[]>([]);
  const openChatId = signal('chat-1');
  let fixture: ComponentFixture<MessageList>;
  let stream: HTMLElement;
  /** Tells that the content has a new size, as the browser does after the page was rendered. */
  let notifyResize: (() => void) | undefined;

  beforeEach(async () => {
    notifyResize = undefined;
    messages.set([mine(11), theirs(12), myImage(41)]);
    openChatId.set('chat-1');
    stubViewerDom({ width: 800, height: 600 });
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) {
        notifyResize ??= callback; // The first one is of the conversation, not of the image viewer.
      }
      observe(): void {}
      disconnect(): void {}
    });
    HTMLElement.prototype.scrollIntoView = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ChatStore,
          useValue: {
            messages, openChatId, openChat: () => ADA, pinnedMessage: () => undefined,
            pendingEditId: () => null, localAudioUrl: () => null,
          },
        },
        { provide: TypingTracker, useValue: { chatIds: () => new Set() } },
        { provide: PhoneNavigation, useValue: { isPhone: () => false } },
        { provide: KeycloakService, useValue: stubKeycloak(ME) },
        { provide: MessageService, useValue: {} },
      ],
    });
    fixture = TestBed.createComponent(MessageList);
    await fixture.whenStable();
    stream = get('.message-stream');
    scrollUp(stream);
  });

  afterEach(() => {
    fixture.destroy();
    vi.unstubAllGlobals();
  });

  // Spec files share loaded modules. The next one may mock the socket that ChatStore has loaded here.
  afterAll(() => { vi.resetModules(); });

  const get = <T extends HTMLElement>(selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(selector)!;

  async function click(selector: string): Promise<void> {
    get(selector).click();
    await fixture.whenStable();
  }

  /** Shows other messages, which gives the content another size. */
  async function show(...shown: ShownMessage[]): Promise<void> {
    messages.set(shown);
    await fixture.whenStable();
    notifyResize!();
  }

  it('stays in place while a message is edited, also when the browser reports the new size', async () => {
    await show(...messages(), theirs(13));
    expect(stream.scrollTop).toBe(END);
    await click('[data-message-id="11"] [aria-label="Message actions"]');
    await click('.edit-item');

    Object.defineProperty(stream, 'scrollHeight', { get: () => END + 500, configurable: true });
    await show(...messages(), theirs(14));
    expect(stream.scrollTop).toBe(END);
  });

  it('stays in place when a sent text gets its id, but not when a message comes', async () => {
    const text: ShownMessage = { ...mine(77), id: undefined, state: undefined, key: 'text-1' };
    await show(...messages(), text);
    stream.scrollTop = 5;
    await show(...messages().slice(0, -1), { ...text, id: 77, state: 'SENT' });
    expect(stream.scrollTop).toBe(5);
    await show(...messages(), theirs(78));
    expect(stream.scrollTop).toBe(END);
  });

  it('stays in place when messages only go, but not when one comes at the same time', async () => {
    await show(mine(11), theirs(12), theirs(14));
    stream.scrollTop = 5;
    await show(mine(11), theirs(12));
    expect(stream.scrollTop).toBe(5);
    await show(mine(11), theirs(13));
    expect(stream.scrollTop).toBe(END);
  });

  it('stays in place when a sent text moves above a message that came before its answer', async () => {
    const text: ShownMessage = { ...mine(77), id: undefined, state: undefined, key: 'text-1' };
    await show(theirs(78), text);
    stream.scrollTop = 5;
    await show({ ...text, id: 77 }, theirs(78));
    expect(stream.scrollTop).toBe(5);
  });

  it('stays at a message it jumped to, until another chat is opened', async () => {
    place(stream, 0, 600);
    place(get('[data-message-id="11"]'), -300, -250);
    fixture.componentInstance.jumpTo(11);
    await show(...messages(), theirs(13));
    expect(stream.scrollTop).toBe(5);
    openChatId.set('chat-2');
    await show(theirs(21));
    expect(stream.scrollTop).toBe(END);
  });

  it('can be removed right after the image viewer was closed', async () => {
    vi.useFakeTimers();
    get('[data-message-id="41"] img').dispatchEvent(new Event('load'));
    get('.message-image-button').click();
    expect(fixture.componentInstance.isViewerOpen()).toBe(true);
    fixture.componentInstance.closeImageViewer();
    fixture.destroy();
    expect(() => vi.runAllTimers()).not.toThrow();
    vi.useRealTimers();
  });
});
