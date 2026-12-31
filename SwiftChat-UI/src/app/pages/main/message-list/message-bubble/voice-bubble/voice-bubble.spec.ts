import { waveformSeekRatio } from './voice-bubble';

describe('waveformSeekRatio', () => {
  it('returns 0 at the left edge', () => {
    expect(waveformSeekRatio(100, 100, 200)).toBe(0);
  });

  it('returns 1 at the right edge', () => {
    expect(waveformSeekRatio(300, 100, 200)).toBe(1);
  });

  it('returns 0.5 at the middle', () => {
    expect(waveformSeekRatio(200, 100, 200)).toBe(0.5);
  });

  it('clamps clicks left of the container to 0', () => {
    expect(waveformSeekRatio(50, 100, 200)).toBe(0);
    expect(waveformSeekRatio(-100, 100, 200)).toBe(0);
  });

  it('clamps clicks right of the container to 1', () => {
    expect(waveformSeekRatio(350, 100, 200)).toBe(1);
    expect(waveformSeekRatio(1000, 100, 200)).toBe(1);
  });

  it('returns 0 for a zero-width rect', () => {
    expect(waveformSeekRatio(100, 100, 0)).toBe(0);
  });

  it('returns 0 for a negative-width rect', () => {
    expect(waveformSeekRatio(100, 100, -200)).toBe(0);
  });

  it('is independent of which child bar was hit (client-coordinate based)', () => {
    // A click at 75% of the container width, even if its event target
    // was a narrow bar span well inside the container.
    expect(waveformSeekRatio(250, 100, 200)).toBeCloseTo(0.75);
  });
});
