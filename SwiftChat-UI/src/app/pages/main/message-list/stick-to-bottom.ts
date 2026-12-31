import {afterNextRender, DestroyRef, Directive, ElementRef, inject, input} from '@angular/core';

/** How close to the end still counts as being there, for fractional scroll positions. */
const BOTTOM_TOLERANCE_PX = 2;

/**
 * Keeps a scroll container at its end while its content or its own height changes,
 * for example when images finish loading, until the user scrolls up.
 */
@Directive({
  selector: '[appStickToBottom]',
  exportAs: 'appStickToBottom',
  host: {'(scroll)': 'onScroll()'}
})
export class StickToBottom {
  /** The element inside the container that grows with the content. */
  readonly content = input.required<HTMLElement>({alias: 'appStickToBottom'});

  private readonly container = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private sticking = true;
  private lastScrollTop = 0;
  private lastEnd = 0;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const observer = new ResizeObserver(() => {
        this.onScroll(); // A scroll just before the resize has not sent its event yet.
        if (this.sticking) {
          this.scrollToBottom();
        }
      });
      observer.observe(this.content());
      observer.observe(this.container);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  scrollToBottom(): void {
    this.sticking = true;
    this.container.scrollTop = this.container.scrollHeight;
    this.lastScrollTop = this.container.scrollTop;
    this.lastEnd = this.end();
  }

  /** Leaves the view alone until `scrollToBottom` is called or the user scrolls to the end. */
  stopFollowing(): void {
    this.sticking = false;
  }

  /** Scrolls smoothly to an element. Stops following the end if that moves the view. */
  scrollToElement(element: HTMLElement): void {
    const view = this.container.getBoundingClientRect();
    const target = element.getBoundingClientRect();
    const {scrollTop} = this.container;
    const centered = scrollTop + target.top + target.height / 2 - (view.top + view.height / 2);
    const destination = Math.max(0, Math.min(centered, this.end()));
    if (Math.abs(destination - scrollTop) > BOTTOM_TOLERANCE_PX) {
      this.sticking = false;
      this.lastScrollTop = scrollTop;
    }
    element.scrollIntoView({behavior: 'smooth', block: 'center'});
  }

  private end(): number {
    return this.container.scrollHeight - this.container.clientHeight;
  }

  protected onScroll(): void {
    const {scrollTop} = this.container;
    const end = this.end();
    if (scrollTop === this.lastScrollTop) {
      this.lastEnd = end;
      return;
    }
    // The end may have moved after the user reached it. Being past the old end does not
    // count: when an image loads above, the browser moves scrollTop to hold the view still.
    const reachedOldEnd = Math.abs(scrollTop - this.lastEnd) <= BOTTOM_TOLERANCE_PX;
    if (reachedOldEnd || end - scrollTop <= BOTTOM_TOLERANCE_PX) {
      this.sticking = true;
    } else if (scrollTop < this.lastScrollTop) {
      // Being away from the end is not enough: the content may have grown since
      // scrollToBottom(), whose scroll event arrives later. Only moving up counts.
      this.sticking = false;
    }
    this.lastScrollTop = scrollTop;
    this.lastEnd = end;
  }
}
