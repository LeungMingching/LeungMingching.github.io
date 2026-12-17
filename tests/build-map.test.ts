import { describe, expect, it, vi, afterEach } from 'vitest';
import { buildMapData } from '../scripts/build-map.mjs';

/** Synthetic GeoJSON: a large triangle standing in for Japan + a tiny islet for Maldives.
 * Rings are wound CLOCKWISE (d3-geo convention: exterior ring clockwise = small area;
 * RFC7946's counterclockwise rule reads as the sphere's complement in d3). */
const countries = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { name: 'Japan' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [130, 31],
            [135, 36],
            [141, 46],
            [146, 40],
            [130, 31],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      properties: { name: 'Maldives' },
      // Mirrors Natural Earth 50m reality: only the Malé atoll sliver exists at
      // this scale, so the country-centre coordinate (used as the dot) lies
      // OUTSIDE the fitted feature — the inset dot must not rely on projecting it.
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [73.38, 3.23],
            [73.38, 4.25],
            [73.53, 4.25],
            [73.53, 3.23],
            [73.38, 3.23],
          ],
        ],
      },
    },
  ],
};

const locations = [
  { en: 'Hakodate', zh: '函馆', lat: 41.7681, lng: 140.7288 }, // inside the Japan triangle
  { en: 'Closetown', zh: '近镇', lat: 41.0, lng: 140.0 }, // inside, ~1.06° from Hakodate → spreads apart
  { en: 'Maldives', zh: '马尔代夫', lat: 3.2028, lng: 73.2207 }, // outside → inset
  { en: 'Nowhere', zh: '无处', lat: 0, lng: 0 }, // outside and not Maldives → warn + skip
];

afterEach(() => vi.restoreAllMocks());

describe('buildMapData', () => {
  it('returns a positive viewBox and a non-empty japan path', () => {
    const map = buildMapData({ countries, locations, width: 1000 });
    expect(map.vb.w).toBeGreaterThan(0);
    expect(map.vb.h).toBeGreaterThan(0);
    expect(typeof map.japanPath).toBe('string');
    expect(map.japanPath.length).toBeGreaterThan(0);
  });

  it('projects in-frame locations inside the viewBox', () => {
    const map = buildMapData({ countries, locations, width: 1000 });
    const hakodate = map.dots.find((d: { en: string }) => d.en === 'Hakodate');
    expect(hakodate).toBeDefined();
    expect(hakodate.x).toBeGreaterThanOrEqual(map.vb.x);
    expect(hakodate.x).toBeLessThanOrEqual(map.vb.x + map.vb.w);
    expect(hakodate.y).toBeGreaterThanOrEqual(map.vb.y);
    expect(hakodate.y).toBeLessThanOrEqual(map.vb.y + map.vb.h);
  });

  it('spreads near-coincident in-frame dots apart, keeping true positions as anchors', () => {
    const map = buildMapData({ countries, locations, width: 1000 });
    const hakodate = map.dots.find((d: { en: string }) => d.en === 'Hakodate');
    const closetown = map.dots.find((d: { en: string }) => d.en === 'Closetown');
    expect(hakodate.ax).toBeDefined();
    expect(closetown.ax).toBeDefined();
    // anchors hold the true geographic positions (still inside the frame)
    for (const d of [hakodate, closetown]) {
      expect(d.ax).toBeGreaterThanOrEqual(map.vb.x);
      expect(d.ay).toBeGreaterThanOrEqual(map.vb.y);
    }
    // displaced pixel positions are at least ~24px apart at the 320px render height
    const sep = Math.hypot(hakodate.x - closetown.x, hakodate.y - closetown.y);
    expect(sep).toBeGreaterThanOrEqual(90);
  });

  it('routes out-of-frame locations into the inset circle and warns once about the rest', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const map = buildMapData({ countries, locations, width: 1000 });
    const { cx, cy, r } = map.inset;
    expect(map.inset.dots.map((d: { en: string }) => d.en)).toEqual(['Maldives']);
    const maldives = map.inset.dots[0];
    const dist = Math.hypot(maldives.x - cx, maldives.y - cy);
    // The window draws no coastline, so the dot must sit at its centre.
    expect(dist).toBeLessThanOrEqual(r * 0.5);
    expect(map.dots.some((d: { en: string }) => d.en === 'Nowhere')).toBe(false);
    expect(map.inset.dots.some((d: { en: string }) => d.en === 'Nowhere')).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/Nowhere/);
  });
});
