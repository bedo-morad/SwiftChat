import { ComponentFixture, TestBed } from '@angular/core/testing';

import { MessageResponse } from '../../../../services/models/message-response';
import { MessageService } from '../../../../services/services/message.service';
import { mine, theirImage } from '../../test-data.testing';
import { MessageBubble } from './message-bubble';

/** What must not happen when a message changes. What it shows is in the specs of the main page. */
describe('MessageBubble', () => {
  let fixture: ComponentFixture<MessageBubble>;
  const find = <T extends HTMLElement>(selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(selector);

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [{ provide: MessageService, useValue: {} }] });
    fixture = TestBed.createComponent(MessageBubble);
  });

  async function show(message: MessageResponse, inputs: Record<string, unknown> = {}): Promise<void> {
    for (const [name, value] of Object.entries({ message, own: true, sender: 'You', ...inputs })) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
  }

  it('does not load its image again when the message is seen', async () => {
    await show(theirImage(41));
    const image = find<HTMLImageElement>('img')!;
    const loaded = vi.spyOn(image, 'src', 'set');
    await show({ ...theirImage(41), state: 'SEEN' });
    expect(find('[aria-label="Seen"]')).not.toBeNull();
    expect(find('img')).toBe(image);
    expect(loaded).not.toHaveBeenCalled();
  });

  it('keeps the draft and the focus of its editor when the message is seen', async () => {
    await show(mine(11), { editing: true });
    const box = find<HTMLTextAreaElement>('textarea')!;
    expect(document.activeElement).toBe(box);
    box.value = 'draft';
    box.dispatchEvent(new Event('input'));
    await show({ ...mine(11), state: 'SEEN' }, { editing: true });
    expect(find('textarea')).toBe(box);
    expect(box.value).toBe('draft');
    expect(document.activeElement).toBe(box);
  });

  it('keeps room for the menu button while a text is being sent', async () => {
    await show({ ...mine(11), id: undefined, state: undefined });
    expect(find('.message-menu-trigger')!.tagName).toBe('SPAN');
    await show(mine(11));
    expect(find('.message-menu-trigger')!.tagName).toBe('BUTTON');
    expect(find('.message-menu-trigger.placeholder')).toBeNull();
  });
});
