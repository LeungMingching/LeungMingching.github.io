import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { join } from 'node:path';
import featured from '../src/data/featured.json';

type Entry = { slug: string; image: string; width?: number; height?: number };

describe('featured.json image dimensions', () => {
  it('declares width/height matching the real intrinsic size of each image', async () => {
    for (const entry of featured as Entry[]) {
      expect(entry.width, `${entry.slug} should declare width`).toBeTruthy();
      expect(entry.height, `${entry.slug} should declare height`).toBeTruthy();
      const meta = await sharp(join('public', entry.image)).metadata();
      expect(entry.width, `${entry.slug} width`).toBe(meta.width);
      expect(entry.height, `${entry.slug} height`).toBe(meta.height);
    }
  });
});
