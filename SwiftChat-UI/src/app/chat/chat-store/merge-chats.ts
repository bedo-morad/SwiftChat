import {ChatResponse} from '../../services/models/chat-response';

/**
 * Combines chats loaded from the server with what changed on screen while the request
 * was running, which is newer than its answer.
 *
 * @param before the list on screen when the request started
 * @param current the list on screen now
 * @param openChatId its messages count as seen, and it stays listed in any case
 */
export function mergeChats(
  before: ChatResponse[],
  current: ChatResponse[],
  loaded: ChatResponse[],
  openChatId: string | undefined
): ChatResponse[] {
  const beforeById = new Map(before.map(chat => [chat.id, chat]));
  const currentById = new Map(current.map(chat => [chat.id, chat]));
  const loadedIds = new Set(loaded.map(chat => chat.id));

  const merged = loaded.map(chat => {
    const newest = <Key extends 'pinnedMessageId' | 'favoritedAt'>(key: Key): ChatResponse[Key] => {
      const now = currentById.get(chat.id)?.[key];
      const changed = (now ?? null) !== (beforeById.get(chat.id)?.[key] ?? null);
      return changed ? now : chat[key];
    };
    return {
      ...chat,
      pinnedMessageId: newest('pinnedMessageId'),
      favoritedAt: newest('favoritedAt'),
      unreadCount: chat.id === openChatId ? 0 : chat.unreadCount
    };
  });
  // Such as a chat just started from the contact list, or by someone's first message.
  const missing = current.filter(chat =>
    !loadedIds.has(chat.id) && (chat.id === openChatId || !beforeById.has(chat.id)));
  return [...missing, ...merged];
}
