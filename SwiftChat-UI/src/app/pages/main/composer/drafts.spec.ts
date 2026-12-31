import { Drafts } from './drafts';

describe('Drafts', () => {
  it('puts a text back in front of the one typed since, and otherwise exactly as it was', () => {
    const drafts = new Drafts();
    drafts.putBack('chat-1', ' hello ');
    expect(drafts.text('chat-1')).toBe(' hello ');

    drafts.set('chat-1', 'typed since');
    drafts.putBack('chat-1', 'hello');
    expect(drafts.text('chat-1')).toBe('hello typed since');
    expect(drafts.text('chat-2')).toBe('');
  });
});
