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
  const beforeIds = new Set(before.map(message => message.id));
  const currentById = new Map(current.map(message => [message.id, message]));
  const loadedIds = new Set(loaded.map(message => message.id));

  const merged = loaded.filter(message => !deletedIds.has(message.id!)).map(message => {
    const shown = currentById.get(message.id);
    if (!shown) {
      return message;
    }
    // Requests can overlap, so either copy can be the older one.
    const newer = editTime(shown) > editTime(message) ? shown : message;
    const state = shown.state === 'SEEN' ? shown.state : message.state;
    const unchanged = shown.content === newer.content
      && editTime(shown) === editTime(newer)
      && shown.state === state;
    return unchanged ? shown : {...newer, state};
  });
  const addedSince = current.filter(message => !loadedIds.has(message.id) && !beforeIds.has(message.id));
  return [...merged, ...addedSince];
}

/** Parsed, because the same time can have fewer digits once it comes from the database. */
function editTime(message: MessageResponse): number {
  return message.editedAt ? Date.parse(message.editedAt) : 0;
}
