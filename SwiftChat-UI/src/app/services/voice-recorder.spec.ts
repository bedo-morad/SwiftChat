import { formatRecordingTimer, selectRecorderMimeType } from './voice-recorder';

describe('selectRecorderMimeType', () => {
  it('returns the first supported candidate in probe order', () => {
    const probed: string[] = [];
    const result = selectRecorderMimeType(m => {
      probed.push(m);
      return true;
    });
    expect(result).toBe('audio/webm;codecs=opus');
    expect(probed).toEqual(['audio/webm;codecs=opus']);
  });

  it('falls back to audio/webm when opus is unsupported', () => {
    expect(selectRecorderMimeType(m => m === 'audio/webm')).toBe('audio/webm');
  });

  it('falls back to video/webm when only that is supported', () => {
    const probed: string[] = [];
    const result = selectRecorderMimeType(m => {
      probed.push(m);
      return m === 'video/webm';
    });
    expect(result).toBe('video/webm');
    expect(probed).toEqual(['audio/webm;codecs=opus', 'audio/webm', 'video/webm']);
  });

  it('returns null when no candidate is supported', () => {
    expect(selectRecorderMimeType(() => false)).toBeNull();
  });
});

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
