import {inject, Injectable, OnDestroy, signal} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {ChatEvent} from './chat-event';
import {ChatSocket} from './chat-socket';

/** Shorter than the expiry, so that someone who keeps typing is shown without gaps. */
const SEND_INTERVAL_MS = 2000;
const EXPIRY_MS = 3000;

/**
 * Who is typing, in both directions. There is no event for having stopped, so typing
 * ends with the message or a while after the last signal.
 * Provide it from the component that uses it, so that its timers end with it.
 */
@Injectable()
export class TypingTracker implements OnDestroy {
  private readonly socket = inject(ChatSocket);

  private readonly typing = signal(new Set<string>());
  /** The chats in which the other person is typing. */
  readonly chatIds = this.typing.asReadonly();

  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private lastSent = {chatId: '', at: 0};

  constructor() {
    this.socket.events.pipe(takeUntilDestroyed()).subscribe(event => this.apply(event));
  }

  /** Call it on every change of the text. It tells the other person only now and then. */
  userTyped(chatId: string): void {
    const now = Date.now();
    if (this.lastSent.chatId === chatId && now - this.lastSent.at < SEND_INTERVAL_MS) {
      return;
    }
    if (this.socket.sendTyping(chatId)) {
      this.lastSent = {chatId, at: now};
    }
  }

  ngOnDestroy(): void {
    this.timers.forEach(timer => clearTimeout(timer));
    this.timers.clear();
  }

  private apply(event: ChatEvent): void {
    switch (event.type) {
      case 'TYPING':
        this.start(event.chatId);
        break;
      case 'MESSAGE':
      case 'IMAGE':
      case 'AUDIO':
        this.stop(event.chatId);
        break;
    }
  }

  private start(chatId: string): void {
    this.typing.update(chatIds => chatIds.has(chatId) ? chatIds : new Set(chatIds).add(chatId));
    clearTimeout(this.timers.get(chatId));
    this.timers.set(chatId, setTimeout(() => this.stop(chatId), EXPIRY_MS));
  }

  private stop(chatId: string): void {
    clearTimeout(this.timers.get(chatId));
    this.timers.delete(chatId);
    this.typing.update(chatIds => {
      if (!chatIds.has(chatId)) {
        return chatIds;
      }
      const others = new Set(chatIds);
      others.delete(chatId);
      return others;
    });
  }
}
