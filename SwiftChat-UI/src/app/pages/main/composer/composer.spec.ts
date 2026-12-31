import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { categories } from '@ctrl/ngx-emoji-mart/ngx-emoji';

import { ChatStore } from '../../../chat/chat-store/chat-store';
import { TypingTracker } from '../../../chat/typing-tracker';
import { ChatResponse } from '../../../services/models/chat-response';
import { ToastService } from '../../../utils/toast/toast-service';
import { PhoneNavigation } from '../phone-navigation';
import { ADA, ALAN } from '../test-data.testing';
import { FakeMicrophone, stubVoiceApis } from '../voice.testing';
import { Composer } from './composer';
import { Drafts } from './drafts';

/** Details that are hard to see from outside. The rest is in main-composer and main-recording.spec.ts. */
describe('Composer', () => {
  const openChat = signal<ChatResponse>(ADA);
  const isPhone = signal(false);
  const sendVoice = vi.fn<ChatStore['sendVoice']>();
  let fixture: ComponentFixture<Composer>;

  beforeEach(async () => {
    openChat.set(ADA);
    isPhone.set(false);
    sendVoice.mockReset();
    stubVoiceApis(new FakeMicrophone());
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} }); // For the emoji picker.
    categories.forEach(category => category.emojis?.splice(10)); // Rendering them all takes long.
    TestBed.configureTestingModule({
      providers: [
        Drafts,
        { provide: ChatStore, useValue: { openChat, openChatId: () => openChat().id, sendVoice } },
        { provide: TypingTracker, useValue: { userTyped: () => {} } },
        { provide: PhoneNavigation, useValue: { isPhone } },
        { provide: ToastService, useValue: { error: () => {} } },
      ],
    });
    fixture = TestBed.createComponent(Composer);
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    vi.unstubAllGlobals();
  });

  // Spec files share loaded modules. The next one may mock the socket that ChatStore has loaded here.
  afterAll(() => { vi.resetModules(); });

  const get = <T extends HTMLElement>(selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(selector)!;

  it('leaves the cursor where the user is typing', async () => {
    const box = get<HTMLInputElement>('.message-input');
    box.value = 'hello Ada';
    box.setSelectionRange(5, 5);
    const written = vi.spyOn(box, 'value', 'set');
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(written).not.toHaveBeenCalled();
    expect(box.selectionStart).toBe(5);
  });

  it('sends a recording to its own chat when another one was opened but is not on screen yet', async () => {
    get<HTMLButtonElement>('[aria-label="Record a voice message"]').click();
    await vi.waitFor(() => expect(get('.rec-send')).not.toBeNull());
    openChat.set(ALAN);
    get<HTMLButtonElement>('.rec-send').click();
    await vi.waitFor(() => expect(sendVoice).toHaveBeenCalledOnce());
    expect(sendVoice.mock.lastCall![0]).toBe(ADA);
  });

  it.each([
    ['as wide as the screen on phones', true, /^100%$/],
    ['at its own width in wider windows', false, /px$/],
  ])('shows the emoji picker %s', async (_, phone, width) => {
    isPhone.set(phone);
    get<HTMLButtonElement>('[aria-label="Choose an emoji"]').click();
    await fixture.whenStable();
    expect(get('.emoji-mart').style.width).toMatch(width);
  });
});
