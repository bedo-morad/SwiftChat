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

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const observer = new ResizeObserver(() => {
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
  }

  /** Stops following the end until the user or scrollToBottom() returns there. */
  release(): void {
    this.sticking = false;
  }

  protected onScroll(): void {
    const {scrollTop, scrollHeight, clientHeight} = this.container;
    if (scrollHeight - clientHeight - scrollTop <= BOTTOM_TOLERANCE_PX) {
      this.sticking = true;
    } else if (scrollTop < this.lastScrollTop) {
      // Being away from the end is not enough: the content may have grown since
      // scrollToBottom(), whose scroll event arrives later. Only moving up counts.
      this.sticking = false;
    }
    this.lastScrollTop = scrollTop;
  }
}
