import {ChatResponse} from '../../services/models/chat-response';

/**
 * Puts chats loaded from the server on screen. What changed on screen since the request
 * started stays, because the answer may have been read before it.
 *
 * @param current the chats on screen now
 * @param changes the changed fields with their newest values, by chat id
 * @param openChatId its messages count as seen, and it stays listed in any case
 */
export function mergeChats(
  current: ChatResponse[],
  loaded: ChatResponse[],
  changes: ReadonlyMap<string | undefined, Partial<ChatResponse>>,
  openChatId: string | undefined
): ChatResponse[] {
  const merged = loaded.map(chat => {
    const newest = {...chat, ...changes.get(chat.id)};
    return chat.id === openChatId ? {...newest, unreadCount: 0} : newest;
  });
  // Such as a chat just started from the contact list, or by someone's first message.
  const loadedIds = new Set(loaded.map(chat => chat.id));
  const missing = current.filter(chat =>
    !loadedIds.has(chat.id) && (chat.id === openChatId || changes.has(chat.id)));
  return [...missing, ...merged];
}
