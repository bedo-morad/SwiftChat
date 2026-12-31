import { Drafts } from './drafts';

describe('Drafts', () => {
  it('puts texts back in front of the one typed since, and otherwise exactly as they were', () => {
    const drafts = new Drafts();
    drafts.putBack('chat-1', [' hello ']);
    expect(drafts.text('chat-1')).toBe(' hello ');

    drafts.set('chat-1', 'typed since');
    drafts.putBack('chat-1', ['one', 'two']);
    expect(drafts.text('chat-1')).toBe('one two typed since');
    expect(drafts.text('chat-2')).toBe('');
  });
});
