/**
 * jsdom has no modal dialogs, ResizeObserver, pointer capture or layout. These
 * stand-ins cover what the viewer calls; `fit` is the size of its fit area.
 */
export function stubViewerDom(fit: { width: number; height: number }): void {
  const dialog = HTMLDialogElement.prototype;
  dialog.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  dialog.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
  globalThis.ResizeObserver = class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
  HTMLElement.prototype.setPointerCapture = () => {};
  const inFitArea = (size: number) => ({
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains('viewer-fit-area') ? size : 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', inFitArea(fit.width));
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', inFitArea(fit.height));
}
