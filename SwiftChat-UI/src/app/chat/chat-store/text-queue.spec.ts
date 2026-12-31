import { ShownMessage } from './shown-message';
import { TextQueue } from './text-queue';

/** The order and failures that the server reports are covered by the spec of `ChatStore`. */
describe('TextQueue', () => {
  it('returns the texts and goes on with the next one when sending breaks with an error', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const queue = new TextQueue();
    const broken = new Error('fail');
    const [one, two, three] = ['one', 'two', 'three'].map(content => ({ content }));
    const send = vi.fn(async (_text: ShownMessage) => true).mockRejectedValueOnce(broken);
    const unsent = [queue.add('chat-1', one, send), queue.add('chat-1', two, send)];
    expect(await Promise.all(unsent)).toEqual([[one, two], []]);
    expect(logged).toHaveBeenCalledExactlyOnceWith(broken);
    logged.mockRestore();

    expect(await queue.add('chat-1', three, send)).toEqual([]);
    expect(send.mock.calls).toEqual([[one], [three]]);
  });
});
