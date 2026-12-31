import {afterRenderEffect, Component, computed, effect, ElementRef, inject, signal, untracked, viewChild} from '@angular/core';
import {PickerComponent} from '@ctrl/ngx-emoji-mart';
import {EmojiEvent} from '@ctrl/ngx-emoji-mart/ngx-emoji';
import {ChatStore} from '../../../chat/chat-store/chat-store';
import {TypingTracker} from '../../../chat/typing-tracker';
import {ChatResponse} from '../../../services/models/chat-response';
import {PhoneNavigation} from '../phone-navigation';
import {Drafts} from './drafts';
import {VoiceRecorder} from './voice-recorder';
import {VoiceRecorderBar} from './voice-recorder-bar/voice-recorder-bar';

/**
 * How long the microphone button does nothing after sending. It takes the place of Send, so the
 * second click of a double click would start a recording. iPhones don't count clicks in `detail`.
 */
const DOUBLE_CLICK_MS = 500;

/** The bar below the conversation, for sending texts, images and voice messages to the open chat. */
@Component({
  selector: 'app-composer',
  imports: [PickerComponent, VoiceRecorderBar],
  templateUrl: './composer.html',
  styleUrl: './composer.scss',
  providers: [VoiceRecorder],
})
export class Composer {
  private readonly store = inject(ChatStore);
  private readonly typing = inject(TypingTracker);
  protected readonly phone = inject(PhoneNavigation);
  private readonly drafts = inject(Drafts);
  protected readonly recorder = inject(VoiceRecorder);

  /** Not there while recording. */
  private readonly messageBox = viewChild<ElementRef<HTMLInputElement>>('messageBox');

  /** The page shows the composer only while a chat is open. */
  private readonly chatId = computed(() => this.store.openChatId()!);
  protected readonly canSend = computed(() => this.draft().trim() !== '');
  protected readonly showEmojis = signal(false);
  /** The chat that was open when the recording started. */
  private recordedFor: ChatResponse | undefined;
  private lastSentAt = 0;

  constructor() {
    // A recording that was not sent does not follow the user into another chat.
    effect(() => {
      this.chatId();
      untracked(() => this.recorder.cancel());
    });
    // Not a [value] binding: that compares the draft with what it wrote last, not with what is
    // in the box by now.
    afterRenderEffect({write: () => this.showDraft()});
  }

  /** The unsent text of the open chat. */
  protected draft(): string {
    return this.drafts.text(this.chatId());
  }

  protected changeText(text: string): void {
    this.drafts.set(this.chatId(), text);
    if (text.trim()) {
      this.typing.userTyped(this.chatId());
    }
  }

  protected addEmoji({emoji}: EmojiEvent): void {
    this.changeText(this.draft() + emoji.native);
    this.showDraft();
  }

  protected sendOnEnter(event: KeyboardEvent): void {
    // Browsers report 229 for a key that an input method (IME) has used, as Enter to accept a
    // suggestion in Japanese. Not `isComposing`: Android keyboards also compose ordinary words,
    // and it is still true for the Enter that should send them.
    const isUsedByInputMethod = event.keyCode === 229;
    if (event.key === 'Enter' && !isUsedByInputMethod) {
      void this.sendText();
    }
  }

  /** The box is free at once for the next text. If this one can't be sent, it comes back. */
  protected async sendText(): Promise<void> {
    const chatId = this.chatId();
    const text = this.draft();
    if (!this.canSend()) {
      return;
    }
    this.lastSentAt = Date.now();
    this.drafts.set(chatId, '');
    this.showDraft();
    this.showEmojis.set(false);
    const unsent = await this.store.sendText(text);
    if (unsent.length) {
      this.putBack(chatId, unsent);
    }
  }

  protected sendImage(input: HTMLInputElement): void {
    const file = input.files?.[0];
    if (file) {
      // Without this, picking the same file again would not fire a change event.
      input.value = '';
      this.store.sendImage(file);
    }
  }

  protected async startRecording(): Promise<void> {
    if (Date.now() - this.lastSentAt < DOUBLE_CLICK_MS) {
      return;
    }
    this.recordedFor = this.store.openChat();
    if (await this.recorder.start()) {
      this.showEmojis.set(false);
    }
  }

  protected async sendRecording(): Promise<void> {
    this.lastSentAt = Date.now();
    const chat = this.recordedFor;
    const audio = await this.recorder.finish();
    if (chat && audio) {
      this.store.sendVoice(chat, audio);
    }
  }

  /** Keeps the cursor where the user is typing now, which moves to the right. */
  private putBack(chatId: string, unsent: string[]): void {
    const box = this.messageBox()?.nativeElement;
    const length = box?.value.length ?? 0;
    const start = box?.selectionStart ?? 0;
    const end = box?.selectionEnd ?? 0;
    const direction = box?.selectionDirection ?? undefined;
    this.drafts.putBack(chatId, unsent);
    this.showDraft();
    if (box && box === document.activeElement) {
      const shift = box.value.length - length;
      box.setSelectionRange(start + shift, end + shift, direction);
    }
  }

  /**
   * Call it after changing the draft here, without waiting for the next render: a key pressed
   * before that would save the old text of the box as the draft.
   */
  private showDraft(): void {
    const box = this.messageBox()?.nativeElement;
    const draft = this.draft();
    // Writing the same text again would move the cursor.
    if (box && box.value !== draft) {
      box.value = draft;
    }
  }
}
