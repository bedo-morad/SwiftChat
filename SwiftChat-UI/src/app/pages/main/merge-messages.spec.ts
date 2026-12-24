import { MessageResponse } from '../../services/models/message-response';
import { mergeMessages } from './merge-messages';

describe('mergeMessages', () => {
  const none = new Set<number>();
  const message = (id: number, extra: MessageResponse = {}): MessageResponse =>
    ({ id, content: `text ${id}`, type: 'TEXT', state: 'SENT', ...extra });

  it('keeps the objects of unchanged messages', () => {
    const list = [message(1), message(2)];
    const merged = mergeMessages(list, list, [message(1), message(2), message(3)], none);
    expect(merged[0]).toBe(list[0]);
    expect(merged[1]).toBe(list[1]);
    expect(merged.length).toBe(3);
  });

  it('takes missed edits and drops messages deleted while offline', () => {
    const list = [message(1), message(2)];
    const loaded = [message(1, { content: 'edited', editedAt: 'later' })];
    expect(mergeMessages(list, list, loaded, none)).toEqual(loaded);
  });

  it('keeps an edit saved while the request was running', () => {
    const edited = message(1, { content: 'edited', editedAt: 'later' });
    expect(mergeMessages([message(1)], [edited], [message(1)], none)).toEqual([edited]);
  });

  it('takes a missed edit even if the message was marked as seen meanwhile', () => {
    const seen = message(1, { state: 'SEEN' });
    const loaded = message(1, { content: 'edited', editedAt: 'later' });
    expect(mergeMessages([message(1)], [seen], [loaded], none)).toEqual([{ ...loaded, state: 'SEEN' }]);
  });

  it('keeps messages added meanwhile and leaves out deleted ones', () => {
    const merged = mergeMessages([message(1)], [message(4)], [message(1), message(2)], new Set([1]));
    expect(merged.map(({ id }) => id)).toEqual([2, 4]);
  });
});
