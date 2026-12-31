import { Component, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { StickToBottom } from './stick-to-bottom';

@Component({
  imports: [StickToBottom],
  template: '<div class="stream" [appStickToBottom]="content"><div #content></div></div>',
})
class Host {
  readonly stick = viewChild.required(StickToBottom);
}

describe('StickToBottom', () => {
  const VIEW_HEIGHT = 500;
  let stick: StickToBottom;
  let stream: HTMLElement;
  let contentHeight: number;
  let viewHeight: number;
  let notifyResize: () => void;

  // jsdom has no layout, so the stream clamps its scroll position here like a browser.
  beforeEach(async () => {
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) {
        notifyResize = callback;
      }
      observe(): void {}
      disconnect(): void {}
    });
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    stick = fixture.componentInstance.stick();
    stream = fixture.nativeElement.querySelector('.stream');
    contentHeight = 1000;
    viewHeight = VIEW_HEIGHT;
    let top = 0;
    Object.defineProperties(stream, {
      scrollHeight: { get: () => contentHeight },
      clientHeight: { get: () => viewHeight },
      scrollTop: {
        get: () => top,
        set: (value: number) => (top = Math.max(0, Math.min(value, contentHeight - viewHeight))),
      },
    });
    stick.scrollToBottom();
    scrolled();
  });

  afterEach(() => vi.unstubAllGlobals());

  function scrolled(): void {
    stream.dispatchEvent(new Event('scroll'));
  }

  function userScrollsTo(top: number): void {
    stream.scrollTop = top;
    scrolled();
  }

  function imageLoads(height = 300): void {
    contentHeight += height;
    notifyResize();
  }

  const distanceFromBottom = () => contentHeight - viewHeight - stream.scrollTop;

  it('stays at the bottom while images load', () => {
    imageLoads();
    imageLoads();
    expect(distanceFromBottom()).toBe(0);
  });

  it('stays at the bottom when an image grows the content before the scroll event arrives', () => {
    stick.scrollToBottom();
    contentHeight += 300;
    scrolled();
    notifyResize();
    expect(distanceFromBottom()).toBe(0);
  });

  it('stays at the bottom when the stream itself gets smaller', () => {
    viewHeight -= 60;
    notifyResize();
    expect(distanceFromBottom()).toBe(0);
  });

  it('leaves the position alone once the user has scrolled up, even a little', () => {
    userScrollsTo(490);
    imageLoads();
    expect(stream.scrollTop).toBe(490);
  });

  it('follows the bottom again when the user returns to it', () => {
    userScrollsTo(100);
    userScrollsTo(500);
    imageLoads();
    expect(distanceFromBottom()).toBe(0);
  });

  it('follows when the end moves after the user returns to it, before the scroll event', () => {
    userScrollsTo(100);
    stream.scrollTop = 500;
    contentHeight += 300;
    scrolled();
    notifyResize();
    expect(distanceFromBottom()).toBe(0);
  });

  it('follows when the resize is reported before the scroll event', () => {
    userScrollsTo(100);
    stream.scrollTop = 500;
    viewHeight -= 60;
    notifyResize();
    scrolled();
    expect(distanceFromBottom()).toBe(0);
  });

  it('leaves the position alone when the scroll up has not sent its event yet', () => {
    stream.scrollTop = 200;
    imageLoads();
    expect(stream.scrollTop).toBe(200);
  });

  it('leaves the user where they are when an image above moves scrollTop past the old end', () => {
    userScrollsTo(200);
    contentHeight += 900;
    stream.scrollTop = 1100; // Scroll anchoring: same distance from the bottom.
    notifyResize();
    scrolled();
    expect(stream.scrollTop).toBe(1100);
  });

  it('stays where it is after stopFollowing(), until the end is shown again', () => {
    stick.stopFollowing();
    imageLoads();
    expect(stream.scrollTop).toBe(500);

    stick.scrollToBottom();
    imageLoads();
    expect(distanceFromBottom()).toBe(0);
  });

  describe('scrollToElement()', () => {
    /** An element 100px high, at `top` within the content. */
    function elementAt(top: number): HTMLElement {
      const element = document.createElement('div');
      element.scrollIntoView = vi.fn();
      element.getBoundingClientRect = () => new DOMRect(0, top - stream.scrollTop, 100, 100);
      return element;
    }

    beforeEach(() => {
      stream.getBoundingClientRect = () => new DOMRect(0, 0, 100, viewHeight);
    });

    it('stops following the end when it moves the view', () => {
      const element = elementAt(100);
      stick.scrollToElement(element);
      expect(element.scrollIntoView).toHaveBeenCalled();
      imageLoads();
      expect(stream.scrollTop).toBe(500);

      stick.scrollToBottom();
      imageLoads();
      expect(distanceFromBottom()).toBe(0);
    });

    it('keeps following the end when the element cannot move the view', () => {
      stick.scrollToElement(elementAt(900));
      imageLoads();
      expect(distanceFromBottom()).toBe(0);
    });
  });
});
