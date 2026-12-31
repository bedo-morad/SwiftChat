import {signal} from '@angular/core';
import {MessageResponse} from '../../services/models/message-response';
import {mergeMessages} from './merge-messages';

/**
 * The messages of the open chat, oldest first. It keeps them right when answers arrive
 * late or out of order. Part of `ChatStore`, which decides which chat is open.
 */
export class Conversation {
  private readonly list = signal<MessageResponse[]>([]);
  readonly messages = this.list.asReadonly();

  // Kept so that a list requested before a deletion cannot bring the message back.
  private readonly deletedIds = new Set<number>();
  /** Removed from the screen, but not yet confirmed by the server. */
  private readonly hiddenIds = new Set<number>();

  /** Object URLs of voice messages sent from here, by message id. */
  private readonly localAudioUrls = signal<ReadonlyMap<number, string>>(new Map());

  clear(): void {
    this.list.set([]);
    this.localAudioUrls().forEach(url => URL.revokeObjectURL(url));
    this.localAudioUrls.set(new Map());
  }

  has(messageId: number): boolean {
    return this.list().some(message => message.id === messageId);
  }

  /** @param before the messages when the request for `loaded` started */
  merge(before: MessageResponse[], loaded: MessageResponse[]): void {
    const goneIds = new Set([...this.deletedIds, ...this.hiddenIds]);
    this.list.update(current => mergeMessages(before, current, loaded, goneIds));
  }

  /**
   * The message may already be listed, when a reload finished before its event or answer.
   *
   * @param audio the recording of a voice message sent from here, so that it plays without loading
   */
  append(message: MessageResponse, audio?: Blob): void {
    if (message.id == null || !this.has(message.id)) {
      this.list.update(messages => [...messages, message]);
    }
    if (audio && message.id != null) {
      const url = URL.createObjectURL(audio);
      this.localAudioUrls.update(urls => new Map(urls).set(message.id!, url));
    }
  }

  edit(messageId: number, content: string, editedAt: string | undefined): void {
    this.list.update(messages => messages.map(message =>
      message.id === messageId ? {...message, content, editedAt} : message));
  }

  /** Marks what this user has received. In the open chat that is everything the other one sent. */
  markSeenBy(userId: string): void {
    this.list.update(messages => messages.map(message =>
      message.recipientId === userId && message.state !== 'SEEN' ? {...message, state: 'SEEN'} : message));
  }

  /** Removes a message that the server has deleted. */
  remove(messageId: number): void {
    this.hiddenIds.delete(messageId);
    this.deletedIds.add(messageId);
    this.drop(messageId);
  }

  /** Removes a message until the server confirms with `remove`, or `unhide` takes it back. */
  hide(messageId: number): void {
    this.hiddenIds.add(messageId);
    this.drop(messageId);
  }

  /** Allows a hidden message again. False when the server has deleted it meanwhile. */
  unhide(messageId: number): boolean {
    this.hiddenIds.delete(messageId);
    return !this.deletedIds.has(messageId);
  }

  /** Puts a message back in its place. */
  restore(message: MessageResponse): void {
    if (this.has(message.id!)) {
      return;
    }
    const messages = [...this.list()];
    const next = messages.findIndex(other => other.id! > message.id!);
    messages.splice(next < 0 ? messages.length : next, 0, message);
    this.list.set(messages);
  }

  localAudioUrl(message: MessageResponse): string | null {
    return this.localAudioUrls().get(message.id!) ?? null;
  }

  private drop(messageId: number): void {
    if (this.has(messageId)) {
      this.list.update(messages => messages.filter(message => message.id !== messageId));
    }
  }
}
