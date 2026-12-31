import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  afterRenderEffect,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { detectImageType, imageDataUrl, imageFileName, imageTimeLabel } from '../../../../utils/image-attachment';

const DRAG_THRESHOLD_PX = 4;
const SCROLL_KEYS = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'];

export interface ViewerImage {
  id: number;
  /** Base64 payload without a data URL prefix. */
  media: string;
  /** Natural size in image pixels. */
  width: number;
  height: number;
  sender: string;
  sentAt?: string;
}

interface Drag {
  x: number;
  y: number;
  scrollLeft: number;
  scrollTop: number;
  /** Aborting it removes the drag's move listener. */
  listener: AbortController;
}

/**
 * Modal image viewer. Render it to open it on `initialId`, and remove it when
 * `closed` fires. `images` may change while open: the open image is followed by
 * id, and the viewer closes itself once that image is gone.
 */
@Component({
  selector: 'app-image-viewer',
  templateUrl: './image-viewer.html',
  styleUrl: './image-viewer.scss',
  // On document, not the dialog: keys must work even if focus is on the page body.
  host: { '(document:keydown)': 'onKeydown($event)' },
})
export class ImageViewer {
  readonly images = input.required<ViewerImage[]>();
  readonly initialId = input.required<number>();
  readonly closed = output<void>();

  private readonly currentId = linkedSignal(() => this.initialId());
  private readonly index = computed(() => this.images().findIndex(image => image.id === this.currentId()));
  protected readonly current = computed<ViewerImage | undefined>(() => this.images()[this.index()]);
  // Zero or one item, so @for can key the <img> by id and never show the
  // previous picture at the next one's size.
  protected readonly shown = computed(() => this.images().filter(image => image.id === this.currentId()));

  protected readonly hasPrevious = computed(() => this.index() > 0);
  protected readonly hasNext = computed(() => this.index() >= 0 && this.index() < this.images().length - 1);
  protected readonly counter = computed(() =>
    this.images().length > 1 ? `${this.index() + 1} of ${this.images().length}` : '');

  protected readonly timeLabel = computed(() => imageTimeLabel(this.current()?.sentAt));
  protected readonly description = computed(() => {
    const sender = this.current()?.sender;
    const subject = sender === 'You' ? 'Your image' : `Image from ${sender}`;
    return [subject, this.timeLabel()].filter(Boolean).join(', ');
  });
  protected readonly imageDataUrl = imageDataUrl;
  protected readonly download = computed(() => {
    const image = this.current();
    if (!image) {
      return null;
    }
    const type = detectImageType(image.media);
    return {
      url: imageDataUrl(image.media),
      name: imageFileName(image.sentAt, type.extension),
    };
  });

  /** Space a fitted image may use; its margins come from the stylesheet. */
  private readonly available = signal({ width: 0, height: 0 });
  private readonly zoomRequested = linkedSignal({ source: this.currentId, computation: () => false });
  protected readonly zoomable = computed(() => {
    const image = this.current();
    const { width, height } = this.available();
    return !!image && width > 0 && height > 0 && (image.width > width || image.height > height);
  });
  protected readonly zoomed = computed(() => this.zoomRequested() && this.zoomable());
  protected readonly size = computed(() => {
    const image = this.current();
    if (!image) {
      return { width: 0, height: 0 };
    }
    const { width, height } = this.available();
    const scale = this.zoomed() ? 1 : Math.min(1, width / image.width, height / image.height);
    return { width: image.width * scale, height: image.height * scale };
  });

  protected readonly dragging = signal(false);
  private drag: Drag | null = null;
  private suppressClick = false;

  private readonly injector = inject(Injector);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly fitArea = viewChild.required<ElementRef<HTMLElement>>('fitArea');
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private readonly closeButton = viewChild.required<ElementRef<HTMLButtonElement>>('closeButton');
  private readonly previousButton = viewChild<ElementRef<HTMLButtonElement>>('previousButton');
  private readonly nextButton = viewChild<ElementRef<HTMLButtonElement>>('nextButton');

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      this.dialog().nativeElement.showModal();
      this.closeButton().nativeElement.focus();
      this.measure();
      const observer = new ResizeObserver(() => this.measure());
      observer.observe(this.fitArea().nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
    });
    destroyRef.onDestroy(() => this.drag?.listener.abort());

    effect(() => {
      if (!this.current()) {
        this.closed.emit();
      }
    });

    // An arrow that disappears while focused would drop focus to the page.
    afterRenderEffect(() => {
      // Read both before choosing, so that either one disappearing re-runs this.
      const arrows = [this.previousButton(), this.nextButton()];
      const fallback = arrows.find(arrow => arrow) ?? this.closeButton();
      const dialog = this.dialog().nativeElement;
      if (dialog.open && !dialog.contains(document.activeElement)) {
        fallback.nativeElement.focus();
      }
    });
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected step(offset: -1 | 1): void {
    const target = this.images()[this.index() + offset];
    if (this.index() < 0 || !target) {
      return;
    }
    this.endDrag();
    this.currentId.set(target.id);
  }

  protected onKeydown(event: KeyboardEvent): void {
    // Enter held on a chat image would otherwise close the viewer it just opened,
    // because focus moves to the close button. Enter held on an arrow would bounce
    // at the last image, because focus moves to the other arrow.
    if (event.key === 'Enter' && event.repeat) {
      event.preventDefault();
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      this.step(event.key === 'ArrowLeft' ? -1 : 1);
    } else if (SCROLL_KEYS.includes(event.key)) {
      // A zoomed image is panned by pointer only.
      event.preventDefault();
    }
  }

  protected onStageClick(event: MouseEvent): void {
    if (this.suppressClick) {
      this.suppressClick = false;
      return;
    }
    if (!(event.target instanceof HTMLImageElement)) {
      this.close();
    } else if (this.zoomed()) {
      this.zoomRequested.set(false);
    } else if (this.zoomable()) {
      this.zoomInAt(event, event.target);
    }
  }

  /** Zooms to actual size, keeping the clicked point under the cursor. */
  private zoomInAt(event: MouseEvent, element: HTMLElement): void {
    const image = this.current()!;
    const rect = element.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * image.width;
    const y = ((event.clientY - rect.top) / rect.height) * image.height;
    this.zoomRequested.set(true);
    afterNextRender(() => {
      const stage = this.stage().nativeElement;
      const stageRect = stage.getBoundingClientRect();
      stage.scrollLeft = x - (event.clientX - stageRect.left);
      stage.scrollTop = y - (event.clientY - stageRect.top);
    }, { injector: this.injector });
  }

  // Wheel, trackpad and touch pan through native scrolling; only the mouse needs help.
  protected onPointerDown(event: PointerEvent): void {
    this.suppressClick = false;
    if (event.pointerType !== 'mouse' || event.button !== 0) {
      return;
    }
    this.endDrag();
    const stage = this.stage().nativeElement;
    const { scrollLeft, scrollTop } = stage;
    const listener = new AbortController();
    this.drag = { x: event.clientX, y: event.clientY, scrollLeft, scrollTop, listener };
    // Not a template listener: Angular would re-render this component and its
    // parent, with every message in the chat, on each move.
    stage.addEventListener('pointermove', move => this.onPointerMove(move), { signal: listener.signal });
  }

  private onPointerMove(event: PointerEvent): void {
    if (!this.drag) {
      return;
    }
    if (!(event.buttons & 1)) {
      this.endDrag();
      return;
    }
    const dx = event.clientX - this.drag.x;
    const dy = event.clientY - this.drag.y;
    const stage = this.stage().nativeElement;
    if (!this.dragging()) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) {
        return;
      }
      this.dragging.set(true);
      this.suppressClick = true;
      // Not on pointerdown: capture would retarget a plain click to the stage.
      stage.setPointerCapture(event.pointerId);
    }
    if (this.zoomed()) {
      stage.scrollLeft = this.drag.scrollLeft - dx;
      stage.scrollTop = this.drag.scrollTop - dy;
    }
  }

  protected endDrag(): void {
    this.drag?.listener.abort();
    this.drag = null;
    this.dragging.set(false);
  }

  private measure(): void {
    const { clientWidth: width, clientHeight: height } = this.fitArea().nativeElement;
    this.available.set({ width, height });
  }
}
