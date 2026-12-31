import {defaultIfEmpty, Observable, Subscriber, take} from 'rxjs';
import {MessageResponse} from '../../services/models/message-response';

interface QueuedText {
  send: () => Observable<MessageResponse>;
  result: Subscriber<MessageResponse>;
}

/**
 * Sends the texts of a chat one after another, so that they arrive in the order in which the
 * user sent them. When one fails, those behind it are not sent, because they would arrive
 * without it. Part of `ChatStore`.
 */
export class TextQueue {
  /** By chat id. The first text of each is on its way to the server. */
  private readonly queues = new Map<string, QueuedText[]>();

  /**
   * The result completes without a message when the text was not sent.
   *
   * @param send called when it is this text's turn. It completes without a message on failure.
   */
  add(chatId: string, send: () => Observable<MessageResponse>): Observable<MessageResponse> {
    return new Observable(result => {
      const queue = this.queues.get(chatId) ?? [];
      this.queues.set(chatId, queue);
      queue.push({send, result});
      if (queue.length === 1) {
        this.sendFirst(queue);
      }
    });
  }

  private sendFirst(queue: QueuedText[]): void {
    const {send, result} = queue[0];
    send().pipe(take(1), defaultIfEmpty(null)).subscribe(message => {
      if (!message) {
        // The last one first: each goes in front of the text box, which puts them in order again.
        queue.splice(0).reverse().forEach(text => text.result.complete());
        return;
      }
      result.next(message);
      queue.shift();
      if (queue.length) {
        this.sendFirst(queue);
      }
    });
  }
}
