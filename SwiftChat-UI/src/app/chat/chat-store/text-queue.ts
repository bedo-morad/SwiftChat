import {signal} from '@angular/core';
import {ShownMessage} from './shown-message';

/**
 * Sends the texts of a chat one after another, so that they arrive in the order in which the
 * user sent them. Part of `ChatStore`.
 */
export class TextQueue {
  /** By chat id, only while texts are being sent. */
  private readonly queues = signal<ReadonlyMap<string, readonly ShownMessage[]>>(new Map());

  /** The texts of a chat that have not been sent yet. The first one is on its way to the server. */
  texts(chatId: string | undefined): readonly ShownMessage[] {
    return this.queues().get(chatId!) ?? [];
  }

  /**
   * Sends a text, and then those added meanwhile. When one fails, it stops, because the texts
   * behind it would arrive without it.
   *
   * @param send sends one text to the chat. The result is false when that failed.
   * @returns the failed text and those behind it, or nothing when all were sent. Also nothing
   *   for a text that has to wait: the call that is sending the texts before it reports it.
   */
  async add(chatId: string, text: ShownMessage, send: (text: ShownMessage) => Promise<boolean>): Promise<readonly ShownMessage[]> {
    const mustWait = this.texts(chatId).length > 0;
    this.set(chatId, [...this.texts(chatId), text]);
    if (mustWait) {
      return [];
    }
    try {
      while (this.texts(chatId).length && await send(this.texts(chatId)[0])) {
        this.set(chatId, this.texts(chatId).slice(1));
      }
    } catch (error) {
      console.error(error); // A bug. The texts are returned like after any other failure.
    }
    const unsent = this.texts(chatId);
    this.set(chatId, []);
    return unsent;
  }

  private set(chatId: string, texts: readonly ShownMessage[]): void {
    this.queues.update(queues => {
      const changed = new Map(queues);
      if (texts.length) {
        changed.set(chatId, texts);
      } else {
        changed.delete(chatId);
      }
      return changed;
    });
  }
}
