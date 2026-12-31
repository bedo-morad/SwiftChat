import { selectRecorderMimeType } from './voice-recorder';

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
