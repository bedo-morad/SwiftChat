import {Injectable, signal} from '@angular/core';

/**
 * The text of each chat that is in the message box and not sent yet, kept in memory only.
 * Closing a chat on a phone destroys the composer, so provide this from the page around it.
 */
@Injectable()
export class Drafts {
  /** By chat id. */
  private readonly texts = signal<ReadonlyMap<string, string>>(new Map());

  text(chatId: string): string {
    return this.texts().get(chatId) ?? '';
  }

  set(chatId: string, text: string): void {
    this.texts.update(texts => new Map(texts).set(chatId, text));
  }

  /** Puts texts that could not be sent in front of what was typed since. */
  putBack(chatId: string, unsent: string[]): void {
    this.set(chatId, [...unsent, this.text(chatId)].filter(Boolean).join(' '));
  }
}
