import { describe, expect, it } from 'vitest';
import { layoutMosaic } from '../src/lib/mosaic';
import type { PhotoEntry } from '../src/types';

/** Minimal synthetic PhotoEntry: only width/height drive the solver. */
function mk(width: number, height: number): PhotoEntry {
  return {
    file: `mk-${width}x${height}`,
    web: '/photos/x.webp',
    thumb: '/photos/thumbs/x.webp',
    width,
    height,
    title: {},
    location: {},
  };
}

const LANDSCAPE = [1600, 1067] as const; // 3:2
const PORTRAIT = [1067, 1600] as const; // 2:3

/** 12 photos: 11 landscape 3:2 with one portrait at index 5 (mirrors the real Hokkaido group). */
function twelve(): PhotoEntry[] {
  return Array.from({ length: 12 }, (_, i) => (i === 5 ? mk(...PORTRAIT) : mk(...LANDSCAPE)));
}

describe('layoutMosaic', () => {
  it('returns row mode with no tiles for an empty array', () => {
    expect(layoutMosaic([])).toEqual({ mode: 'row', tiles: [] });
  });

  it('n=1 → single mode, flex grow = natural aspect, no grid spans', () => {
    const layout = layoutMosaic([mk(...LANDSCAPE)]);
    expect(layout.mode).toBe('single');
    expect(layout.tiles).toHaveLength(1);
    expect(layout.tiles[0].flex?.grow).toBe(1600 / 1067);
    expect(layout.tiles[0].grid).toBeUndefined();
  });

  it('n=2 (landscape+portrait) → row mode, grow follows each aspect', () => {
    const layout = layoutMosaic([mk(...LANDSCAPE), mk(...PORTRAIT)]);
    expect(layout.mode).toBe('row');
    expect(layout.tiles.map((t) => t.flex?.grow)).toEqual([1600 / 1067, 1067 / 1600]);
  });

  it('12-photo group → grid mode, hero is first landscape with desktop span 8×17', () => {
    const layout = layoutMosaic(twelve());
    expect(layout.mode).toBe('grid');
    expect(layout.tiles[0].grid?.role).toBe('hero');
    expect(layout.tiles[0].grid?.desktop).toEqual({ colSpan: 8, rowSpan: 17 });
  });

  it('preserves direction: portrait tile narrow+tall, landscape tiles wide', () => {
    const layout = layoutMosaic(twelve());
    const portrait = layout.tiles[5];
    expect(portrait.grid?.role).toBe('portrait');
    expect(portrait.grid?.desktop).toEqual({ colSpan: 4, rowSpan: 19 });
    expect(portrait.grid?.mobile).toEqual({ colSpan: 2, rowSpan: 10 });
    const plainLandscape = layout.tiles[1];
    expect(plainLandscape.grid?.role).toBe('landscape');
    expect(plainLandscape.grid?.desktop).toEqual({ colSpan: 6, rowSpan: 13 });
    expect(plainLandscape.grid?.mobile).toEqual({ colSpan: 3, rowSpan: 7 });
  });

  it('all-portrait group → grid mode, hero falls back to first photo, still tall and narrow', () => {
    const layout = layoutMosaic(Array.from({ length: 5 }, () => mk(...PORTRAIT)));
    expect(layout.mode).toBe('grid');
    const hero = layout.tiles[0].grid!;
    expect(hero.desktop.colSpan).toBe(8);
    expect(hero.desktop.rowSpan).toBe(39); // tall portrait hero > 17 of a landscape hero
  });

  it('is deterministic for the same input', () => {
    const a = JSON.stringify(layoutMosaic(twelve()));
    const b = JSON.stringify(layoutMosaic(twelve()));
    expect(a).toBe(b);
  });
});
