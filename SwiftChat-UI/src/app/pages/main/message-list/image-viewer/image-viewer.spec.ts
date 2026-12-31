import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ImageViewer, ViewerImage } from './image-viewer';
import { stubViewerDom } from './image-viewer.testing';

const PNG = btoa('\x89PNG\r\n\x1a\n'.padEnd(60, '\x00'));

function image(id: number, overrides: Partial<ViewerImage> = {}): ViewerImage {
  return {
    id, media: PNG, width: 1600, height: 900, sender: 'Alex Morgan', sentAt: '2025-12-18T14:36:00', ...overrides,
  };
}

describe('ImageViewer', () => {
  let fixture: ComponentFixture<ImageViewer>;
  let root: HTMLElement;
  const closed = vi.fn();

  async function render(images: ViewerImage[], initialId: number): Promise<void> {
    fixture = TestBed.createComponent(ImageViewer);
    root = fixture.nativeElement;
    document.body.appendChild(root);
    fixture.componentRef.setInput('images', images);
    fixture.componentRef.setInput('initialId', initialId);
    fixture.componentInstance.closed.subscribe(closed);
    await settle();
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    closed.mockClear();
    stubViewerDom({ width: 800, height: 600 });
  });

  afterEach(() => root.remove());

  const query = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const picture = () => query<HTMLImageElement>('.viewer-image');
  const stage = () => query('.viewer-stage');
  const next = () => query('.viewer-arrow.next');
  const previous = () => query('.viewer-arrow.previous');
  const counter = () => query('.viewer-counter').textContent;

  async function press(key: string, init: KeyboardEventInit = {}, target: Element = document.body): Promise<KeyboardEvent> {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    await settle();
    return event;
  }

  async function click(element: HTMLElement, init: MouseEventInit = {}): Promise<void> {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, ...init }));
    await settle();
  }

  function pointer(type: string, x: number, y: number, init: PointerEventInit = {}): void {
    picture().dispatchEvent(new PointerEvent(type, {
      bubbles: true, pointerType: 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y, ...init,
    }));
  }

  it('opens as a modal dialog', async () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    await render([image(1)], 1);
    expect(showModal).toHaveBeenCalledTimes(1);
  });

  it('refits the image when the available space changes', async () => {
    let resized: ResizeObserverCallback = () => {};
    globalThis.ResizeObserver = class {
      constructor(callback: ResizeObserverCallback) {
        resized = callback;
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    await render([image(1)], 1);
    expect(picture().style.width).toBe('800px');
    stubViewerDom({ width: 400, height: 600 });
    resized([], {} as ResizeObserver);
    await settle();
    expect(picture().style.width).toBe('400px');
  });

  describe('top bar', () => {
    it('shows sender, time, counter and a download with the real type', async () => {
      await render([image(1), image(2)], 2);
      expect(query<HTMLDialogElement>('dialog').open).toBe(true);
      expect(document.activeElement).toBe(query('.viewer-close'));
      expect(query('.viewer-sender').textContent).toBe('Alex Morgan');
      expect(query('.viewer-time').textContent).toBe('18 Dec 2025, 14:36');
      expect(counter()).toBe('2 of 2');
      expect(picture().alt).toBe('Image from Alex Morgan, 18 Dec 2025, 14:36');
      const link = query<HTMLAnchorElement>('.viewer-download');
      expect(link.download).toBe('SwiftChat-2025-12-18-1436.png');
      expect(link.getAttribute('href')).toBe(`data:image/png;base64,${PNG}`);
    });

    it('has no counter, arrows or arrow bar for a single image', async () => {
      await render([image(1)], 1);
      expect(counter()).toBe('');
      expect(query('.viewer-nav')).toBeNull();
    });
  });

  describe('navigation', () => {
    it('steps with buttons and arrow keys and stops at both ends', async () => {
      await render([image(1), image(2), image(3)], 2);
      await click(next());
      expect(counter()).toBe('3 of 3');
      expect(next()).toBeNull();
      await press('ArrowRight');
      expect(counter()).toBe('3 of 3');

      await press('ArrowLeft');
      await click(previous());
      expect(counter()).toBe('1 of 3');
      expect(previous()).toBeNull();
      await press('ArrowLeft');
      expect(counter()).toBe('1 of 3');
    });

    it('leaves modified arrow keys to the browser', async () => {
      await render([image(1), image(2)], 2);
      const event = await press('ArrowLeft', { altKey: true });
      expect(event.defaultPrevented).toBe(false);
      expect(counter()).toBe('2 of 2');
    });

    it.each([
      ['next', 2, '.previous'],
      ['previous', 2, '.next'],
    ])('keeps focus in the viewer when the focused %s arrow disappears', async (arrow, start, expected) => {
      await render([image(1), image(2), image(3)], start);
      query(`.viewer-arrow.${arrow}`).focus();
      await click(query(`.viewer-arrow.${arrow}`));
      expect(document.activeElement).toBe(query(`.viewer-arrow${expected}`));
    });

    it('focuses the close button when both arrows disappear', async () => {
      await render([image(1), image(2)], 1);
      next().focus();
      fixture.componentRef.setInput('images', [image(1)]);
      await settle();
      expect(document.activeElement).toBe(query('.viewer-close'));
    });

    it('ignores a held Enter', async () => {
      await render([image(1), image(2)], 1);
      expect((await press('Enter', { repeat: true })).defaultPrevented).toBe(true);
      expect((await press('Enter')).defaultPrevented).toBe(false);
    });
  });

  describe('live changes', () => {
    it('stays on the open image while others arrive or go', async () => {
      await render([image(1), image(2)], 2);
      fixture.componentRef.setInput('images', [image(1), image(2), image(3)]);
      await settle();
      expect(counter()).toBe('2 of 3');
      expect(next()).toBeTruthy();

      fixture.componentRef.setInput('images', [image(2), image(3)]);
      await settle();
      expect(counter()).toBe('1 of 2');
      expect(closed).not.toHaveBeenCalled();
    });

    it('keeps zoom when a new image arrives', async () => {
      await render([image(1)], 1);
      await click(picture());
      fixture.componentRef.setInput('images', [image(1), image(2)]);
      await settle();
      expect(stage().classList).toContain('zoomed');
    });

    it('closes when the open image is gone, including after navigating to it', async () => {
      await render([image(1), image(2)], 1);
      await press('ArrowRight');
      fixture.componentRef.setInput('images', [image(1)]);
      await settle();
      expect(closed).toHaveBeenCalledTimes(1);
    });
  });

  describe('closing', () => {
    it('closes from the close button, the dimmed area and a native dialog close (Esc)', async () => {
      await render([image(1)], 1);
      await click(query('.viewer-close'));
      expect(closed).toHaveBeenCalledTimes(1);
      await click(stage());
      expect(closed).toHaveBeenCalledTimes(2);
      query('dialog').dispatchEvent(new Event('close'));
      expect(closed).toHaveBeenCalledTimes(3);
    });

    it('closes from the dimmed area while zoomed, but not from the top bar', async () => {
      await render([image(1)], 1);
      await click(picture());
      await click(query('.viewer-bar'));
      expect(closed).not.toHaveBeenCalled();
      await click(stage());
      expect(closed).toHaveBeenCalledTimes(1);
    });
  });

  describe('zoom', () => {
    it('toggles between fitted and actual size', async () => {
      await render([image(1)], 1);
      expect(picture().style.width).toBe('800px');
      expect(picture().style.height).toBe('450px');
      await click(picture());
      expect(picture().style.width).toBe('1600px');
      expect(picture().style.height).toBe('900px');
      await click(picture());
      expect(picture().style.width).toBe('800px');
      expect(closed).not.toHaveBeenCalled();
    });

    it('keeps the clicked point under the cursor', async () => {
      await render([image(1)], 1);
      vi.spyOn(picture(), 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 200, 800, 450));
      vi.spyOn(stage(), 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 64, 1000, 648));
      await click(picture(), { clientX: 500, clientY: 425 });
      // Image point (800, 450) minus the cursor position within the stage (500, 361).
      expect(stage().scrollLeft).toBe(300);
      expect(stage().scrollTop).toBe(89);
    });

    it('neither stretches nor zooms an image that already fits', async () => {
      await render([image(1, { width: 800, height: 600 })], 1);
      expect(stage().classList).not.toContain('zoomable');
      await click(picture());
      expect(stage().classList).not.toContain('zoomed');
      expect(picture().style.width).toBe('800px');
      expect(closed).not.toHaveBeenCalled();
    });

    it('fits a tall image by height', async () => {
      await render([image(1, { width: 700, height: 1200 })], 1);
      expect(picture().style.width).toBe('350px');
      expect(picture().style.height).toBe('600px');
    });

    it('resets when the image changes', async () => {
      await render([image(1), image(2)], 1);
      await click(picture());
      await press('ArrowRight');
      expect(stage().classList).not.toContain('zoomed');
      await press('ArrowLeft');
      expect(stage().classList).not.toContain('zoomed');
    });

    it('does not pan with the keyboard', async () => {
      await render([image(1)], 1);
      await click(picture());
      for (const key of ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']) {
        expect((await press(key)).defaultPrevented).toBe(true);
      }
    });
  });

  describe('dragging', () => {
    it('captures the pointer once the drag starts, not on pointerdown', async () => {
      await render([image(1)], 1);
      const capture = vi.spyOn(stage(), 'setPointerCapture');
      pointer('pointerdown', 300, 300, { pointerId: 7 });
      expect(capture).not.toHaveBeenCalled();
      pointer('pointermove', 350, 300, { pointerId: 7 });
      pointer('pointermove', 360, 300, { pointerId: 7 });
      expect(capture).toHaveBeenCalledExactlyOnceWith(7);
    });

    it('prevents mousedown from moving focus or dragging the picture', async () => {
      await render([image(1)], 1);
      const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      picture().dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    });

    it('ends when an arrow key changes the image', async () => {
      await render([image(1), image(2)], 1);
      await click(picture());
      pointer('pointerdown', 300, 300);
      pointer('pointermove', 250, 300);
      await settle();
      expect(stage().classList).toContain('dragging');
      await press('ArrowRight');
      expect(stage().classList).not.toContain('dragging');
      pointer('pointermove', 200, 300);
      await settle();
      expect(stage().classList).not.toContain('dragging');
    });

    it('listens for moves only during a drag', async () => {
      await render([image(1)], 1);
      const signals: AbortSignal[] = [];
      const add = stage().addEventListener.bind(stage());
      vi.spyOn(stage(), 'addEventListener').mockImplementation((type: string, handler: any, options: any) => {
        signals.push(options.signal);
        add(type, handler, options);
      });
      pointer('pointerdown', 300, 300);
      expect(signals.map(signal => signal.aborted)).toEqual([false]);
      pointer('pointerup', 300, 300);
      expect(signals.map(signal => signal.aborted)).toEqual([true]);
      pointer('pointerdown', 300, 300);
      fixture.destroy();
      expect(signals.map(signal => signal.aborted)).toEqual([true, true]);
    });

    it('pans a zoomed image and does not count as a click', async () => {
      await render([image(1)], 1);
      await click(picture());
      stage().scrollLeft = 200;
      stage().scrollTop = 100;
      pointer('pointerdown', 300, 300);
      pointer('pointermove', 250, 320);
      await settle();
      expect(stage().scrollLeft).toBe(250);
      expect(stage().scrollTop).toBe(80);
      expect(stage().classList).toContain('dragging');

      pointer('pointerup', 250, 320);
      await click(stage());
      expect(stage().classList).toContain('zoomed');
      expect(stage().classList).not.toContain('dragging');
      expect(closed).not.toHaveBeenCalled();

      pointer('pointerdown', 250, 320);
      pointer('pointerup', 250, 320);
      await click(picture());
      expect(stage().classList).not.toContain('zoomed');
    });

    it('treats a tiny movement as a click', async () => {
      await render([image(1)], 1);
      pointer('pointerdown', 300, 300);
      pointer('pointermove', 302, 301);
      pointer('pointerup', 302, 301);
      await click(picture());
      expect(stage().classList).toContain('zoomed');
    });

    it('does not zoom after a drag on a fitted image', async () => {
      await render([image(1)], 1);
      pointer('pointerdown', 300, 300);
      pointer('pointermove', 350, 300);
      pointer('pointerup', 350, 300);
      await click(picture());
      expect(stage().classList).not.toContain('zoomed');
    });

    it('stops when the button was released elsewhere, and leaves touch to native scrolling', async () => {
      await render([image(1)], 1);
      await click(picture());
      stage().scrollLeft = 0;
      pointer('pointerdown', 300, 300);
      pointer('pointermove', 200, 300, { buttons: 0 });
      pointer('pointermove', 100, 300);
      expect(stage().scrollLeft).toBe(0);
      pointer('pointerdown', 300, 300, { pointerType: 'touch' });
      pointer('pointermove', 200, 300, { pointerType: 'touch' });
      expect(stage().scrollLeft).toBe(0);
    });
  });
});
