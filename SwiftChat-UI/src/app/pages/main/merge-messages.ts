import {MessageResponse} from '../../services/models/message-response';

/**
 * Combines messages loaded from the server with what changed on screen while the
 * request was running. Unchanged messages keep their object, because the audio of a
 * voice message just sent is looked up by it.
 *
 * @param before the list on screen when the request started
 * @param current the list on screen now
 */
export function mergeMessages(
  before: MessageResponse[],
  current: MessageResponse[],
  loaded: MessageResponse[],
  deletedIds: ReadonlySet<number>
): MessageResponse[] {
  const beforeById = new Map(before.map(message => [message.id, message]));
  const currentById = new Map(current.map(message => [message.id, message]));
  const loadedIds = new Set(loaded.map(message => message.id));

  const merged = loaded.filter(message => !deletedIds.has(message.id!)).map(message => {
    const shown = currentById.get(message.id);
    if (!shown) {
      return message;
    }
    const old = beforeById.get(message.id);
    if (!old || !sameText(old, shown)) {
      return shown; // Added or edited since the request started.
    }
    const state = shown.state === 'SEEN' ? shown.state : message.state;
    return sameText(shown, message) && shown.state === state ? shown : {...message, state};
  });
  const addedSince = current.filter(message => !loadedIds.has(message.id) && !beforeById.has(message.id));
  return [...merged, ...addedSince];
}

function sameText(a: MessageResponse, b: MessageResponse): boolean {
  return a.content === b.content && (a.editedAt ?? null) === (b.editedAt ?? null);
}
