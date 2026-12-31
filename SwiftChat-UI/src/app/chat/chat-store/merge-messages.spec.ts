import { MessageResponse } from '../../services/models/message-response';
import { mergeMessages } from './merge-messages';
import { messageKey, ShownMessage } from './shown-message';

const EARLIER = '2026-01-01T10:00:00.123456789';
const LATER = '2026-01-01T10:05:00';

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
    const loaded = [message(1, { content: 'edited', editedAt: LATER })];
    expect(mergeMessages(list, list, loaded, none)).toEqual(loaded);
  });

  it('keeps an edit saved while the request was running', () => {
    const edited = message(1, { content: 'edited', editedAt: LATER });
    expect(mergeMessages([message(1)], [edited], [message(1)], none)).toEqual([edited]);
  });

  it('takes a missed edit even if the message was marked as seen meanwhile', () => {
    const seen = message(1, { state: 'SEEN' });
    const loaded = message(1, { content: 'edited', editedAt: LATER });
    expect(mergeMessages([message(1)], [seen], [loaded], none)).toEqual([{ ...loaded, state: 'SEEN' }]);
  });

  it('keeps messages added meanwhile and leaves out deleted ones', () => {
    const merged = mergeMessages([message(1)], [message(4)], [message(1), message(2)], new Set([1]));
    expect(merged.map(({ id }) => id)).toEqual([2, 4]);
  });

  describe('when two requests overlap, both started from an empty list', () => {
    const older = message(1, { content: 'old', editedAt: EARLIER });
    const newer = message(1, { content: 'new', editedAt: LATER });

    it.each([
      ['older', older, newer],
      ['newer', newer, older],
      ['unedited', message(1, { content: 'old' }), newer],
    ])('ends with the newest text when the %s answer comes first', (_, first, second) => {
      const afterFirst = mergeMessages([], [], [first], none);
      expect(mergeMessages([], afterFirst, [second], none)).toEqual([newer]);
    });

    it('keeps the seen state that only one copy has', () => {
      const seen = message(1, { state: 'SEEN' });
      expect(mergeMessages([], [message(1)], [seen], none)).toEqual([seen]);
      expect(mergeMessages([], [seen], [message(1)], none)).toEqual([seen]);
      expect(mergeMessages([], [newer], [{ ...older, state: 'SEEN' }], none)).toEqual([{ ...newer, state: 'SEEN' }]);
    });
  });

  it('keeps the object when only the precision of the edit time differs', () => {
    const shown = message(1, { editedAt: EARLIER });
    expect(mergeMessages([shown], [shown], [message(1, { editedAt: '2026-01-01T10:00:00.123457' })], none)[0]).toBe(shown);
  });

  it('puts messages added meanwhile where the server has them', () => {
    const merged = mergeMessages([], [message(2), message(4)], [message(1), message(3)], none);
    expect(merged.map(({ id }) => id)).toEqual([1, 2, 3, 4]);
  });

  describe('with a text on its way to the server', () => {
    const sending: ShownMessage = { key: 'text-1', senderId: 'me', type: 'TEXT', content: 'hello' };
    const own = (id: number, content: string) => message(id, { senderId: 'me', content });
    const keysOf = (current: MessageResponse[], loaded: MessageResponse[], newestId?: number) =>
      mergeMessages(current, current, loaded, none, sending, newestId).map(messageKey);

    it('gives its key to the message that the server made of it, also when others came after it', () => {
      expect(keysOf([own(1, 'hello')], [own(1, 'hello'), own(2, 'hello'), message(3)], 1)).toEqual([1, 'text-1', 3]);
    });

    it('gives its key to no other message', () => {
      expect(keysOf([], [own(2, 'other')], 1)).toEqual([2]);
      expect(keysOf([], [message(2, { senderId: 'ada', content: 'hello' })], 1)).toEqual([2]);
      expect(keysOf([], [own(2, 'hello'), own(3, 'newer')], 1)).toEqual([2, 3]);
    });

    it('gives its key to no message that is older than its request, or may be', () => {
      expect(keysOf([], [own(1, 'hello')], 1)).toEqual([1]);
      expect(keysOf([], [own(1, 'hello')])).toEqual([1]);
    });
  });
});
