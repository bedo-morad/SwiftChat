import { ComponentFixture, TestBed } from '@angular/core/testing';

import { RecordingState } from '../voice-recorder';
import { VoiceRecorderBar } from './voice-recorder-bar';

describe('VoiceRecorderBar', () => {
  let fixture: ComponentFixture<VoiceRecorderBar>;

  beforeEach(() => {
    fixture = TestBed.createComponent(VoiceRecorderBar);
  });

  async function show(state: RecordingState, elapsedMs = 0): Promise<void> {
    fixture.componentRef.setInput('state', state);
    fixture.componentRef.setInput('elapsedMs', elapsedMs);
    await fixture.whenStable();
  }

  const find = <T extends HTMLElement>(selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(selector);
  const button = (label: string) => find<HTMLButtonElement>(`button[aria-label="${label}"]`);

  it.each([
    ['recording', { dotPaused: false, wavePaused: false, waveStopped: false }],
    ['paused', { dotPaused: true, wavePaused: true, waveStopped: false }],
    ['stopped', { dotPaused: false, wavePaused: false, waveStopped: true }],
  ] as const)('moves only while there is sound to record: %s', async (state, expected) => {
    await show(state, 65_000);
    const has = (selector: string, name: string) => find(selector)!.classList.contains(name);
    expect({
      dotPaused: has('.rec-dot', 'paused'),
      wavePaused: has('.rec-wave', 'paused'),
      waveStopped: has('.rec-wave', 'stopped'),
    }).toEqual(expected);
    expect(find('.rec-timer')!.textContent).toBe('1:05');
  });

  it('offers to pause or to resume, but neither once the recording has stopped', async () => {
    await show('recording');
    expect(button('Pause recording')!.disabled).toBe(false);
    await show('paused');
    expect(button('Pause recording')).toBeNull();
    expect(button('Resume recording')!.disabled).toBe(false);
    await show('stopped');
    expect(button('Pause recording')!.disabled).toBe(true);
  });

  it('reports what the user presses', async () => {
    await show('recording');
    const pressed: string[] = [];
    fixture.componentInstance.cancelled.subscribe(() => pressed.push('cancel'));
    fixture.componentInstance.pauseToggled.subscribe(() => pressed.push('pause'));
    fixture.componentInstance.sent.subscribe(() => pressed.push('send'));
    button('Cancel recording')!.click();
    button('Pause recording')!.click();
    button('Send voice message')!.click();
    expect(pressed).toEqual(['cancel', 'pause', 'send']);
  });
});
