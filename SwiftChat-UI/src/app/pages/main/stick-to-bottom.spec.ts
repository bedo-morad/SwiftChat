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

  it('does not follow after release(), until scrollToBottom()', () => {
    stick.release();
    imageLoads();
    expect(stream.scrollTop).toBe(500);

    stick.scrollToBottom();
    imageLoads();
    expect(distanceFromBottom()).toBe(0);
  });
});
