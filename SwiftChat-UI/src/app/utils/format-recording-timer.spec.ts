import { formatRecordingTimer } from './format-recording-timer';

describe('formatRecordingTimer', () => {
  it('formats milliseconds as m:ss with floored seconds', () => {
    expect(formatRecordingTimer(0)).toBe('0:00');
    expect(formatRecordingTimer(13_000)).toBe('0:13');
    expect(formatRecordingTimer(13_999)).toBe('0:13');
    expect(formatRecordingTimer(65_000)).toBe('1:05');
    expect(formatRecordingTimer(1_800_000)).toBe('30:00');
  });

  it('clamps negative values to 0:00', () => {
    expect(formatRecordingTimer(-1)).toBe('0:00');
    expect(formatRecordingTimer(-5000)).toBe('0:00');
  });
});
