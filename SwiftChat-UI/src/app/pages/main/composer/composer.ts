import {Component, effect, inject, signal, untracked} from '@angular/core';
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
  protected readonly drafts = inject(Drafts);
  protected readonly recorder = inject(VoiceRecorder);

  protected readonly showEmojis = signal(false);
  /** The chat that was open when the recording started. */
  private recordedFor: ChatResponse | undefined;

  constructor() {
    // A recording that was not sent does not follow the user into another chat.
    effect(() => {
      this.store.openChatId();
      untracked(() => this.recorder.cancel());
    });
  }

  protected changeText(text: string): void {
    this.drafts.text.set(text);
    const chatId = this.store.openChatId();
    if (chatId && text.trim()) {
      this.typing.userTyped(chatId);
    }
  }

  protected addEmoji({emoji}: EmojiEvent): void {
    this.changeText(this.drafts.text() + emoji.native);
  }

  protected sendOnEnter(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      void this.sendText();
    }
  }

  protected async sendText(): Promise<void> {
    const text = this.drafts.text();
    if (!text) {
      return;
    }
    const chatId = this.store.openChatId();
    if (!await this.store.sendText(text)) {
      return;
    }
    if (this.store.openChatId() === chatId) {
      this.drafts.text.set('');
      this.showEmojis.set(false);
    } else if (this.drafts.text() === text) {
      // The user went back to the list, or to another chat, before the answer.
      this.drafts.text.set('');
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
