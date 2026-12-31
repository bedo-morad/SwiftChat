import {signal} from '@angular/core';
import {MessageResponse} from '../services/models/message-response';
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

  private localAudioUrls = new WeakMap<MessageResponse, string>();
  private readonly localAudioObjectUrls = new Set<string>();

  clear(): void {
    this.list.set([]);
    this.releaseAudio();
  }

  has(messageId: number): boolean {
    return this.list().some(message => message.id === messageId);
  }

  /** @param before the messages when the request for `loaded` started */
  merge(before: MessageResponse[], loaded: MessageResponse[]): void {
    const current = this.list();
    const merged = mergeMessages(before, current, loaded, new Set([...this.deletedIds, ...this.hiddenIds]));
    this.keepLocalAudio(current, merged);
    this.list.set(merged);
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
    if (audio) {
      const url = URL.createObjectURL(audio);
      this.localAudioObjectUrls.add(url);
      this.localAudioUrls.set(message, url);
    }
  }

  edit(messageId: number, content: string, editedAt: string | undefined): void {
    this.list.update(messages => messages.map(message =>
      message.id === messageId ? {...message, content, editedAt} : message));
  }

  markSeen(): void {
    this.list.update(messages => messages.map(message => ({...message, state: 'SEEN'})));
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
    return this.localAudioUrls.get(message) ?? null;
  }

  releaseAudio(): void {
    this.localAudioObjectUrls.forEach(url => URL.revokeObjectURL(url));
    this.localAudioObjectUrls.clear();
    this.localAudioUrls = new WeakMap();
  }

  private keepLocalAudio(from: MessageResponse[], to: MessageResponse[]): void {
    for (const message of from) {
      const url = this.localAudioUrls.get(message);
      const replacement = url && to.find(candidate => candidate.id === message.id);
      if (replacement) {
        this.localAudioUrls.set(replacement, url);
      }
    }
  }

  private drop(messageId: number): void {
    if (this.has(messageId)) {
      this.list.update(messages => messages.filter(message => message.id !== messageId));
    }
  }
}
