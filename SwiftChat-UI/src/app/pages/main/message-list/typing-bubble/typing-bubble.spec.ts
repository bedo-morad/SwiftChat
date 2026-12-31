import { TestBed } from '@angular/core/testing';

import { TypingBubble } from './typing-bubble';

describe('TypingBubble', () => {
  it('has a name in place of the dots, which are only decoration', async () => {
    const fixture = TestBed.createComponent(TypingBubble);
    await fixture.whenStable();
    const row = (fixture.nativeElement as HTMLElement).querySelector('[aria-label="Typing"]')!;
    expect(row.querySelectorAll('[aria-hidden="true"] .typing-dot')).toHaveLength(3);
    expect(row.textContent!.trim()).toBe('');
  });
});
