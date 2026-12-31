import {signal} from '@angular/core';
import {MessageResponse} from '../../services/models/message-response';
import {insertById, mergeMessages} from './merge-messages';
import {ShownMessage} from './shown-message';

/**
 * The sent and received messages of the open chat, oldest first. It keeps them right when answers arrive
 * late or out of order. Part of `ChatStore`, which decides which chat is open.
 */
export class Conversation {
  private readonly list = signal<ShownMessage[]>([]);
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

  /**
   * @param before the messages when the request for `loaded` started
   * @param sending the text of this chat that is on its way to the server
   * @param newestId the newest message of this chat that was known when the request for `sending` started
   */
  merge(before: ShownMessage[], loaded: MessageResponse[], sending?: ShownMessage, newestId?: number): void {
    const goneIds = new Set([...this.deletedIds, ...this.hiddenIds]);
    this.list.update(current => mergeMessages(before, current, loaded, goneIds, sending, newestId));
  }

  /**
   * Adds a new message, unless a reload has listed it before its event or answer came. The user
   * may even have deleted it since.
   *
   * @param audio the recording of a voice message sent from here, so that it plays without loading
   */
  append(message: ShownMessage, audio?: Blob): void {
    const id = message.id!;
    if (!this.has(id) && !this.deletedIds.has(id) && !this.hiddenIds.has(id)) {
      // `merge` gave the key away if it took the same text from another device for this one.
      const isKeyTaken = message.key !== undefined && this.list().some(({key}) => key === message.key);
      this.list.update(messages => insertById(messages, isKeyTaken ? {...message, key: undefined} : message));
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
  restore(message: ShownMessage): void {
    if (!this.has(message.id!)) {
      this.list.update(messages => insertById(messages, message));
    }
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
