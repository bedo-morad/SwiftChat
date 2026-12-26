// jsdom has no layout, so tests give elements the size and position they need.

export function place(element: HTMLElement, top: number, bottom: number): void {
  element.getBoundingClientRect = () => new DOMRect(0, top, 100, bottom - top);
}

/** How far down the end of a scrollable conversation is. */
export const END = 9999;

/** Makes the conversation long enough to scroll, and scrolls up to old messages. */
export function scrollUp(stream: HTMLElement): void {
  Object.defineProperty(stream, 'scrollHeight', { get: () => END, configurable: true });
  stream.scrollTop = 5;
}
