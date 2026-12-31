import { ComponentFixture, TestBed } from '@angular/core/testing';

import { MessageMenu, messageMenuHeight } from './message-menu';

describe('MessageMenu', () => {
  let fixture: ComponentFixture<MessageMenu>;

  async function show(own: boolean, type: 'TEXT' | 'IMAGE'): Promise<HTMLButtonElement[]> {
    fixture = TestBed.createComponent(MessageMenu);
    for (const [name, value] of Object.entries({ own, type, pinned: false, above: false })) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
    return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'));
  }

  it.each([
    [false, 'TEXT', 1, 52, 58],
    [true, 'IMAGE', 2, 100, 111],
    [true, 'TEXT', 3, 148, 164],
  ] as const)('has a height that fits its items (own: %s, %s)', async (own, type, items, height, onPhones) => {
    expect(await show(own, type)).toHaveLength(items);
    expect(messageMenuHeight(own, type, false)).toBe(height);
    expect(messageMenuHeight(own, type, true)).toBe(onPhones);
  });

  it('reports what the user chooses', async () => {
    const buttons = await show(true, 'TEXT');
    const chosen: string[] = [];
    fixture.componentInstance.editChosen.subscribe(() => chosen.push('edit'));
    fixture.componentInstance.pinChosen.subscribe(() => chosen.push('pin'));
    fixture.componentInstance.deleteChosen.subscribe(() => chosen.push('delete'));
    buttons.forEach(button => button.click());
    expect(chosen).toEqual(['edit', 'pin', 'delete']);
  });
});
