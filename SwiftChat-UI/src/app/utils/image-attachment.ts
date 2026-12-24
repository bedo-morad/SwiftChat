import { formatDate } from '@angular/common';

const LOCALE = 'en-US';

export interface ImageType {
  mime: string;
  extension: string;
}

const JPEG: ImageType = { mime: 'image/jpeg', extension: 'jpg' };

/**
 * Real image type of a base64 payload, read from its leading bytes. The API
 * carries no media type, and a file's original extension may not match its
 * content. Unrecognised data falls back to JPEG.
 */
export function detectImageType(base64: string): ImageType {
  let header: string;
  try {
    // 64 base64 characters are 48 bytes, enough for every signature below.
    header = atob(base64.slice(0, 64));
  } catch {
    return JPEG;
  }
  if (header.startsWith('\x89PNG')) {
    return { mime: 'image/png', extension: 'png' };
  }
  if (header.startsWith('GIF8')) {
    return { mime: 'image/gif', extension: 'gif' };
  }
  if (header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP') {
    return { mime: 'image/webp', extension: 'webp' };
  }
  if (header.slice(4, 8) === 'ftyp') {
    return /avi[fs]/.test(header)
      ? { mime: 'image/avif', extension: 'avif' }
      : { mime: 'image/heic', extension: 'heic' };
  }
  if (header.startsWith('BM')) {
    return { mime: 'image/bmp', extension: 'bmp' };
  }
  if (header.startsWith('\x00\x00\x01\x00')) {
    return { mime: 'image/x-icon', extension: 'ico' };
  }
  return JPEG;
}

/** Whether a base64 payload is an image type the app sends: JPG, PNG, GIF or WebP. */
export function isSupportedImage(base64: string): boolean {
  // detectImageType falls back to JPEG, so check that signature (FF D8 FF) here.
  return base64.startsWith('/9j/')
    || ['image/png', 'image/gif', 'image/webp'].includes(detectImageType(base64).mime);
}

export function imageDataUrl(base64: string): string {
  return `data:${detectImageType(base64).mime};base64,${base64}`;
}

function parseDate(value: string | undefined): Date | null {
  const date = new Date(value ?? '');
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "14:36" for an image sent today, otherwise "18 Dec 2026, 14:36". */
export function imageTimeLabel(sentAt: string | undefined, now = new Date()): string {
  const date = parseDate(sentAt);
  if (!date) {
    return '';
  }
  const isToday = date.toDateString() === now.toDateString();
  return formatDate(date, isToday ? 'HH:mm' : 'd MMM y, HH:mm', LOCALE);
}

/** Download name from the local sent time, e.g. "SwiftChat-2026-12-23-2003.png". */
export function imageFileName(sentAt: string | undefined, extension: string): string {
  const date = parseDate(sentAt);
  const stamp = date ? formatDate(date, 'yyyy-MM-dd-HHmm', LOCALE) : 'image';
  return `SwiftChat-${stamp}.${extension}`;
}
