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
  protected readonly showEmojis = signal(false);
  /** The chat that was open when the recording started. */
  private recordedFor: ChatResponse | undefined;

  constructor() {
    // A recording that was not sent does not follow the user into another chat.
    effect(() => {
      this.chatId();
      untracked(() => this.recorder.cancel());
    });
    // A binding of [value] would compare the draft with the one it wrote last, and miss that
    // the box has another text by now.
    afterRenderEffect({write: () => this.showDraft()});
  }

  /** The unsent text of the open chat. */
  protected draft(): string {
    return this.drafts.text(this.chatId());
  }

  protected readonly canSend = computed(() => this.draft().trim() !== '');

  protected changeText(text: string): void {
    this.drafts.set(this.chatId(), text);
    if (text.trim()) {
      this.typing.userTyped(this.chatId());
    }
  }

  protected addEmoji({emoji}: EmojiEvent): void {
    this.changeText(this.draft() + emoji.native);
  }

  protected sendOnEnter(event: KeyboardEvent): void {
    // Enter also accepts a suggestion of an input method (IME), as for Japanese. Safari ends the
    // composition before this event, and only the key code 229 tells.
    const isComposing = event.isComposing || event.keyCode === 229;
    if (event.key === 'Enter' && !isComposing) {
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
    this.drafts.set(chatId, '');
    this.showDraft(); // Without waiting for the next render: a key may be pressed before it.
    this.showEmojis.set(false);
    if (!await this.store.sendText(text)) {
      this.drafts.putBack(chatId, text);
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

  protected async startRecording(click: MouseEvent): Promise<void> {
    if (click.detail > 1) {
      return; // A double click on Send. Its second click lands here, because this button took the place.
    }
    this.recordedFor = this.store.openChat();
    if (await this.recorder.start()) {
      this.showEmojis.set(false);
    }
  }

  protected async sendRecording(): Promise<void> {
    const chat = this.recordedFor;
    const audio = await this.recorder.finish();
    if (chat && audio) {
      this.store.sendVoice(chat, audio);
    }
  }

  private showDraft(): void {
    const box = this.messageBox()?.nativeElement;
    const draft = this.draft();
    // Writing the same text again would move the cursor.
    if (box && box.value !== draft) {
      box.value = draft;
    }
  }
}
