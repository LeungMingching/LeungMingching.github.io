import { describe, expect, it } from 'vitest';
import { groupPhotosByTrip } from '../src/lib/photos';
import type { PhotoEntry } from '../src/types';

const p = (file: string, trip?: { en: string; zh: string }): PhotoEntry =>
  ({ file, web: '', thumb: '', width: 1, height: 1, title: {}, location: {}, ...(trip ? { trip } : {}) }) as PhotoEntry;

describe('groupPhotosByTrip', () => {
  it('groups consecutive same-trip photos and appends a null-trip group last', () => {
    const groups = groupPhotosByTrip([
      p('a.jpg', { en: 'West Sichuan', zh: '川西' }),
      p('b.jpg', { en: 'West Sichuan', zh: '川西' }),
      p('c.jpg'),
      p('d.jpg', { en: 'Yunnan', zh: '云南' }),
    ]);
    expect(groups).toEqual([
      { trip: { en: 'West Sichuan', zh: '川西' }, photos: [expect.objectContaining({ file: 'a.jpg' }), expect.objectContaining({ file: 'b.jpg' })] },
      { trip: { en: 'Yunnan', zh: '云南' }, photos: [expect.objectContaining({ file: 'd.jpg' })] },
      { trip: null, photos: [expect.objectContaining({ file: 'c.jpg' })] },
    ]);
  });

  it('returns empty array for empty input', () => {
    expect(groupPhotosByTrip([])).toEqual([]);
  });
});
