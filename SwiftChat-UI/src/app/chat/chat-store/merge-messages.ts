import {MessageResponse} from '../../services/models/message-response';
import {ShownMessage} from './shown-message';

/**
 * Combines messages loaded from the server with what changed on screen while the
 * request was running. Unchanged messages keep their object, so they are not rendered again.
 *
 * @param before the list on screen when the request started
 * @param current the list on screen now
 * @param sending the text on its way to the server, which may already have it. It is not in the lists.
 * @param newestId the newest message known when its request started. Without one, it is not looked for.
 */
export function mergeMessages(
  before: ShownMessage[],
  current: ShownMessage[],
  loaded: MessageResponse[],
  deletedIds: ReadonlySet<number>,
  sending?: ShownMessage,
  newestId?: number
): ShownMessage[] {
  const beforeIds = new Set(before.map(message => message.id));
  const currentById = new Map(current.map(message => [message.id, message]));
  const loadedIds = new Set(loaded.map(message => message.id));

  const arrived = sending && newestId !== undefined ? findArrived(sending, newestId, loaded) : undefined;

  const merged = loaded.filter(message => !deletedIds.has(message.id!)).map(message => {
    const shown = currentById.get(message.id);
    if (!shown) {
      return message === arrived ? {...message, key: sending!.key} : message;
    }
    // Requests can overlap, so either copy can be the older one.
    const newer = editTime(shown) > editTime(message) ? shown : message;
    const state = shown.state === 'SEEN' ? shown.state : message.state;
    const unchanged = shown.content === newer.content
      && editTime(shown) === editTime(newer)
      && shown.state === state;
    return unchanged ? shown : {...newer, state, key: shown.key};
  });
  const addedSince = current.filter(message => !loadedIds.has(message.id) && !beforeIds.has(message.id));
  return addedSince.reduce(insertById, merged);
}

/** Ids only go up, so this is the order in which the server has the messages. */
export function insertById(messages: ShownMessage[], message: ShownMessage): ShownMessage[] {
  const next = messages.findIndex(other => other.id! > message.id!);
  return next < 0 ? [...messages, message] : [...messages.slice(0, next), message, ...messages.slice(next)];
}

/**
 * Finds a text whose answer has not come yet among the loaded messages. Only the user's newest message
 * can be it, and only with a higher id than what was there before. If it is the same text from another
 * device, the answer adds this one after all.
 */
function findArrived(text: ShownMessage, newestId: number, loaded: MessageResponse[]): MessageResponse | undefined {
  const newest = loaded.filter(message => message.senderId === text.senderId).at(-1);
  const isArrived = newest?.type === 'TEXT' && newest.content === text.content && newest.id! > newestId;
  return isArrived ? newest : undefined;
}

/** Parsed, because the same time can have fewer digits once it comes from the database. */
function editTime(message: MessageResponse): number {
  return message.editedAt ? Date.parse(message.editedAt) : 0;
}
