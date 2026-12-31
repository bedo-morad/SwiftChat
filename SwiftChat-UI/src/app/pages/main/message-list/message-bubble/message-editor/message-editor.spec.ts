import { ComponentFixture, TestBed } from '@angular/core/testing';

import { MessageEditor } from './message-editor';

/** Opening, saving and cancelling as the user sees it is in main-message-actions.spec.ts. */
describe('MessageEditor', () => {
  let fixture: ComponentFixture<MessageEditor>;
  let box: HTMLTextAreaElement;
  const saved = vi.fn<(text: string) => void>();
  const cancelled = vi.fn();

  beforeEach(async () => {
    saved.mockReset();
    cancelled.mockReset();
    fixture = TestBed.createComponent(MessageEditor);
    fixture.componentRef.setInput('text', 'hello');
    fixture.componentInstance.saved.subscribe(saved);
    fixture.componentInstance.cancelled.subscribe(cancelled);
    await fixture.whenStable();
    box = (fixture.nativeElement as HTMLElement).querySelector('textarea')!;
  });

  async function type(text: string): Promise<void> {
    box.value = text;
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  const press = (key: string, init: KeyboardEventInit = {}) =>
    box.dispatchEvent(new KeyboardEvent('keydown', { key, ...init }));

  it('reports the new text exactly as typed', async () => {
    await type(' hello  Ada ');
    press('Enter');
    expect(saved).toHaveBeenCalledExactlyOnceWith(' hello  Ada ');
    expect(cancelled).not.toHaveBeenCalled();
  });

  it('is cancelled by saving the text that the message already has', () => {
    press('Enter');
    expect(cancelled).toHaveBeenCalledOnce();
    expect(saved).not.toHaveBeenCalled();
  });

  it('keeps the draft and the cursor when saving starts and fails, and saves only once', async () => {
    await type('hello Ada');
    box.setSelectionRange(5, 5);
    const written = vi.spyOn(box, 'value', 'set');
    fixture.componentRef.setInput('saving', true);
    await fixture.whenStable();
    press('Enter');
    expect(saved).not.toHaveBeenCalled();

    fixture.componentRef.setInput('saving', false);
    await fixture.whenStable();
    expect(written).not.toHaveBeenCalled();
    expect(box.selectionStart).toBe(5);
    press('Enter');
    expect(saved).toHaveBeenCalledExactlyOnceWith('hello Ada');
  });
});
