import { ADA, ALAN } from '../../pages/main/test-data.testing';
import { ChatResponse } from '../../services/models/chat-response';
import { mergeChats } from './merge-chats';

describe('mergeChats', () => {
  const NEW: ChatResponse = { id: 'chat-3', name: 'Katherine Johnson' };
  const NONE = new Map<string, Partial<ChatResponse>>();

  it('takes the loaded chats and their order when nothing changed meanwhile', () => {
    const loaded = [ALAN, { ...ADA, lastMessage: 'newer' }];
    expect(mergeChats([ADA, ALAN], loaded, NONE, undefined)).toEqual(loaded);
  });

  it('keeps only the fields that changed, also those that were emptied', () => {
    const loaded = { ...ADA, name: 'Ada King', lastMessage: 'old', favoritedAt: '2026-01-01T10:00:00' };
    const changes = new Map([['chat-1', { lastMessage: 'new', favoritedAt: undefined }]]);
    expect(mergeChats([ADA], [loaded, ALAN], changes, undefined))
      .toEqual([{ ...loaded, lastMessage: 'new', favoritedAt: undefined }, ALAN]);
  });

  it('shows no unread messages in the open chat', () => {
    const [ada, alan] = mergeChats([ADA, ALAN], [ADA, ALAN], NONE, 'chat-1');
    expect(ada.unreadCount).toBe(0);
    expect(alan.unreadCount).toBe(1);
  });

  it('keeps a missing chat only when it is open or changed meanwhile', () => {
    const current = [NEW, ADA];
    expect(mergeChats(current, [ADA], NONE, undefined)).toEqual([ADA]);
    expect(mergeChats(current, [ADA], NONE, 'chat-3')).toEqual([NEW, ADA]);
    expect(mergeChats(current, [ADA], new Map([['chat-3', { unreadCount: 1 }]]), undefined)).toEqual([NEW, ADA]);
  });
});
