import { ComponentFixture, TestBed } from '@angular/core/testing';

import { MessageImage } from './message-image';

/** The names of the images and the focus after the viewer are in main-image-viewer.spec.ts. */
describe('MessageImage', () => {
  let fixture: ComponentFixture<MessageImage>;
  const get = <T extends Element>(selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(selector)!;

  beforeEach(async () => {
    fixture = TestBed.createComponent(MessageImage);
    fixture.componentRef.setInput('media', btoa('GIF89a'));
    fixture.componentRef.setInput('sender', 'Ada Lovelace');
    await fixture.whenStable();
  });

  it('reports the natural size once the image has loaded', () => {
    const sizes: object[] = [];
    fixture.componentInstance.loaded.subscribe(size => sizes.push(size));
    const image = get<HTMLImageElement>('img');
    Object.defineProperties(image, { naturalWidth: { value: 1600 }, naturalHeight: { value: 900 } });
    image.dispatchEvent(new Event('load'));
    expect(sizes).toEqual([{ width: 1600, height: 900 }]);
  });

  it('is no longer a button once it has failed to load', async () => {
    get('img').dispatchEvent(new Event('error'));
    await fixture.whenStable();
    expect(get('button')).toBeNull();
    expect(get<HTMLImageElement>('img').alt).toBe('Shared attachment');
  });
});
