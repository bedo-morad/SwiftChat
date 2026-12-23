import { detectImageType, imageFileName, imageTimeLabel } from './image-attachment';

const encode = (header: string): string => btoa(header.padEnd(80, '\x00'));

describe('detectImageType', () => {
  it.each([
    ['\x89PNG\r\n\x1a\n', 'png', 'image/png'],
    ['\xff\xd8\xff\xe0', 'jpg', 'image/jpeg'],
    ['GIF89a', 'gif', 'image/gif'],
    ['RIFF\x01\x02\x03\x04WEBP', 'webp', 'image/webp'],
    ['\x00\x00\x00\x20ftypavif', 'avif', 'image/avif'],
    ['\x00\x00\x00\x20ftypmif1\x00\x00\x00\x00mif1avif', 'avif', 'image/avif'],
    ['\x00\x00\x00\x20ftypheic', 'heic', 'image/heic'],
    ['BM', 'bmp', 'image/bmp'],
    ['\x00\x00\x01\x00', 'ico', 'image/x-icon'],
  ])('reads the signature %j as %s', (header, extension, mime) => {
    expect(detectImageType(encode(header))).toEqual({ extension, mime });
  });

  it('does not take another RIFF container for WebP', () => {
    expect(detectImageType(encode('RIFF\x01\x02\x03\x04WAVE')).extension).toBe('jpg');
  });

  it('falls back to JPEG for empty, unknown and malformed data', () => {
    expect(detectImageType('').extension).toBe('jpg');
    expect(detectImageType(encode('hello')).extension).toBe('jpg');
    expect(detectImageType('***').extension).toBe('jpg');
  });
});

describe('imageTimeLabel', () => {
  const now = new Date(2026, 11, 23, 20, 3);

  it('shows only the time for an image sent today', () => {
    expect(imageTimeLabel('2026-12-23T14:36:10.123456', now)).toBe('14:36');
    expect(imageTimeLabel(new Date(2026, 11, 23, 0, 0).toString(), now)).toBe('00:00');
  });

  it('shows date and time for any other day, including the same day of another year', () => {
    expect(imageTimeLabel('2026-12-18T14:36:00', now)).toBe('18 Dec 2026, 14:36');
    expect(imageTimeLabel('2026-12-22T23:59:59', now)).toBe('22 Dec 2026, 23:59');
    expect(imageTimeLabel('2025-12-23T09:05:00', now)).toBe('23 Dec 2025, 09:05');
  });

  it('is empty without a valid date', () => {
    expect(imageTimeLabel(undefined, now)).toBe('');
    expect(imageTimeLabel('nonsense', now)).toBe('');
  });
});

describe('imageFileName', () => {
  it('uses the local sent date and time with the given extension', () => {
    expect(imageFileName('2026-12-23T20:03:59', 'png')).toBe('SwiftChat-2026-12-23-2003.png');
    expect(imageFileName(new Date(2026, 0, 2, 3, 4).toString(), 'jpg')).toBe('SwiftChat-2026-01-02-0304.jpg');
  });

  it('stays valid without a date', () => {
    expect(imageFileName(undefined, 'jpg')).toBe('SwiftChat-image.jpg');
  });
});
