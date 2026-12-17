import type { PhotoEntry } from '../types';

export interface SpanSet {
  colSpan: number;
  rowSpan: number;
}

export interface MosaicTile {
  photo: PhotoEntry;
  /** Present when mode === 'grid'. role drives per-tile <img sizes> in PhotoGrid. */
  grid?: {
    role: 'hero' | 'portrait' | 'landscape';
    mobile: SpanSet;
    desktop: SpanSet;
  };
  /** Present when mode is 'row' | 'single'. grow = photo.width / photo.height. */
  flex?: { grow: number };
}

export interface MosaicLayout {
  mode: 'grid' | 'row' | 'single';
  tiles: MosaicTile[];
}

/**
 * Layout constants shared with the CSS in src/styles/global.css (.mosaic-grid).
 * Percent units: tile widths, gaps and row heights are all fractions of the
 * container's inline size, so spans solved at build time hold at every viewport
 * width within a regime. Changing a value here REQUIRES the matching change in
 * .mosaic-grid (columns, grid-auto-rows, gap — desktop and mobile).
 */
export const MOSAIC_DESKTOP = { columns: 12, gapPct: 0.6, rowUnitPct: 2 } as const;
export const MOSAIC_MOBILE = { columns: 6, gapPct: 1.2, rowUnitPct: 4 } as const;

/** colSpan palette: hero (largest), portrait (narrow), landscape (wide). */
const COL_SPAN_DESKTOP = { hero: 8, portrait: 4, landscape: 6 } as const;
const COL_SPAN_MOBILE = { hero: 4, portrait: 2, landscape: 3 } as const;

type Regime = { columns: number; gapPct: number; rowUnitPct: number };

function spanSet(photo: PhotoEntry, colSpan: number, regime: Regime): SpanSet {
  const colW = (100 - (regime.columns - 1) * regime.gapPct) / regime.columns;
  const tileW = colSpan * colW + (colSpan - 1) * regime.gapPct;
  const tileH = (tileW * photo.height) / photo.width;
  const rowSpan = Math.max(1, Math.round((tileH + regime.gapPct) / (regime.rowUnitPct + regime.gapPct)));
  return { colSpan, rowSpan };
}

/**
 * Solve tile spans for a group of photos, at build time.
 *
 * - 1 photo  → 'single': full-width tile at its natural aspect (no crop).
 * - 2–3      → 'row': equal-height flex row, each photo at its natural aspect (no crop).
 * - 4+       → 'grid': first landscape photo (else first photo) becomes the hero;
 *              portrait photos get narrow colSpans, landscape photos wide ones —
 *              a tile's aspect always matches its photo's orientation, so cropping
 *              never flips direction. Small rounding to the row grid costs at most
 *              half a row unit (~1% of container width), absorbed by object-cover.
 */
export function layoutMosaic(photos: PhotoEntry[]): MosaicLayout {
  if (photos.length === 0) return { mode: 'row', tiles: [] };
  if (photos.length === 1) {
    const photo = photos[0];
    return { mode: 'single', tiles: [{ photo, flex: { grow: photo.width / photo.height } }] };
  }
  if (photos.length <= 3) {
    return {
      mode: 'row',
      tiles: photos.map((photo) => ({ photo, flex: { grow: photo.width / photo.height } })),
    };
  }

  const heroIndex = photos.findIndex((photo) => photo.width > photo.height);
  const tiles: MosaicTile[] = photos.map((photo, index) => {
    const isPortrait = photo.width <= photo.height;
    const isHero = heroIndex >= 0 ? index === heroIndex : index === 0; // all-portrait: first photo
    const role = isHero ? 'hero' : isPortrait ? 'portrait' : 'landscape';
    return {
      photo,
      grid: {
        role,
        mobile: spanSet(photo, COL_SPAN_MOBILE[role], MOSAIC_MOBILE),
        desktop: spanSet(photo, COL_SPAN_DESKTOP[role], MOSAIC_DESKTOP),
      },
    };
  });
  return { mode: 'grid', tiles };
}
