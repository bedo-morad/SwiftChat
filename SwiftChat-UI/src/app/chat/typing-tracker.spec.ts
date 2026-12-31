import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';

import { ChatEvent } from './chat-event';
import { ChatSocket } from './chat-socket';
import { TypingTracker } from './typing-tracker';

describe('TypingTracker', () => {
  let events: Subject<ChatEvent>;
  let tracker: TypingTracker;
  const sendTyping = vi.fn<ChatSocket['sendTyping']>();

  beforeEach(() => {
    vi.useFakeTimers();
    events = new Subject();
    sendTyping.mockReset().mockReturnValue(true);
    TestBed.configureTestingModule({
      providers: [TypingTracker, { provide: ChatSocket, useValue: { events, sendTyping } }],
    });
    tracker = TestBed.inject(TypingTracker);
  });

  // Spec files share loaded modules. The next one may mock the socket that ChatSocket has loaded here.
  afterAll(() => { vi.resetModules(); });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  const typing = (chatId: string) => events.next({ type: 'TYPING', chatId, senderId: 'ada', recipientId: 'me' });
  const typingIn = () => [...tracker.chatIds()];

  it('ends in each chat on its own', () => {
    typing('chat-1');
    vi.advanceTimersByTime(1000);
    typing('chat-2');
    expect(typingIn()).toEqual(['chat-1', 'chat-2']);
    vi.advanceTimersByTime(2000);
    expect(typingIn()).toEqual(['chat-2']);
    vi.advanceTimersByTime(1000);
    expect(typingIn()).toEqual([]);
  });

  it('leaves one timer per chat, and none after a message', () => {
    typing('chat-1');
    typing('chat-1');
    typing('chat-2');
    expect(vi.getTimerCount()).toBe(2);
    events.next({
      type: 'AUDIO', messageType: 'AUDIO', chatId: 'chat-1', messageId: 1,
      senderId: 'ada', recipientId: 'me', chatName: 'Ada Lovelace',
    });
    expect(typingIn()).toEqual(['chat-2']);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('does not report a change when nothing changes', () => {
    typing('chat-1');
    const before = tracker.chatIds();
    typing('chat-1');
    events.next({ type: 'SEEN', chatId: 'chat-1', senderId: 'ada', recipientId: 'me' });
    expect(tracker.chatIds()).toBe(before);
  });

  it('leaves no timer behind when it is destroyed, nor starts one afterwards', () => {
    typing('chat-1');
    TestBed.resetTestingModule();
    typing('chat-2');
    expect(vi.getTimerCount()).toBe(0);
  });
});
