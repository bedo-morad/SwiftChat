/**
 * Sends the texts of a chat one after another, so that they arrive in the order in which the
 * user sent them. Part of `ChatStore`.
 */
export class TextQueue {
  /** By chat id, only while texts are being sent. The first one is on its way to the server. */
  private readonly queues = new Map<string, string[]>();

  /**
   * Sends a text, and then those added meanwhile. When one fails, it stops, because the texts
   * behind it would arrive without it.
   *
   * @param send sends one text to the chat. The result is false when that failed.
   * @returns the failed text and those behind it, or nothing when all were sent. Also nothing
   *   for a text that has to wait: the call that is sending the texts before it reports it.
   */
  async add(chatId: string, text: string, send: (text: string) => Promise<boolean>): Promise<string[]> {
    const running = this.queues.get(chatId);
    if (running) {
      running.push(text);
      return [];
    }
    const queue = [text];
    this.queues.set(chatId, queue);
    try {
      while (queue.length && await send(queue[0])) {
        queue.shift();
      }
    } catch (error) {
      console.error(error); // A bug. The texts are returned like after any other failure.
    } finally {
      this.queues.delete(chatId);
    }
    return queue;
  }
}
