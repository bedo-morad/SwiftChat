import {Component, computed, effect, inject, signal, untracked} from '@angular/core';
import {FormsModule} from '@angular/forms';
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
  imports: [FormsModule, PickerComponent, VoiceRecorderBar],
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
  }

  protected sendOnEnter(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      void this.sendText();
    }
  }

  protected async sendText(): Promise<void> {
    const chatId = this.chatId();
    const text = this.draft();
    if (text && await this.store.sendText(text)) {
      this.drafts.set(chatId, '');
      this.showEmojis.set(false);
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
}
