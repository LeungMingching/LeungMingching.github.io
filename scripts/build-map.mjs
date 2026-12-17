import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { geoMercator, geoPath } from 'd3-geo';
import { feature as topoFeature } from 'topojson-client';

const INSET_RADIUS_RATIO = 0.09; // inset circle radius as a share of map width

function inside(point, vb) {
  return (
    point &&
    point[0] >= vb.x &&
    point[0] <= vb.x + vb.w &&
    point[1] >= vb.y &&
    point[1] <= vb.y + vb.h
  );
}

/**
 * Project photo locations onto a static SVG map of Japan (pure, testable).
 *
 * `countries` is a plain GeoJSON FeatureCollection (the topojson->geojson
 * conversion stays in main(), as untested glue). Locations whose projected
 * point falls outside the Japan frame (in practice: Maldives) render inside a
 * circular inset pinned to the bottom-right corner; anything further out is
 * warned about and skipped. Dot keys join photos by exact `location.en` —
 * duplicate en values all light up together, by design.
 */
export function buildMapData({ countries, locations, width = 1000 }) {
  const japan = countries.features.find((f) => f.properties?.name === 'Japan');
  if (!japan) throw new Error('Japan feature not found in countries data');

  const projection = geoMercator().fitWidth(width, japan);
  const path = geoPath(projection);
  const [[x0, y0], [x1, y1]] = path.bounds(japan);
  const padX = (x1 - x0) * 0.02;
  const padY = (y1 - y0) * 0.02;
  const vb = { x: x0 - padX, y: y0 - padY, w: x1 - x0 + 2 * padX, h: y1 - y0 + 2 * padY };

  const dots = [];
  const offFrame = [];
  for (const loc of locations) {
    const point = projection([loc.lng, loc.lat]);
    if (inside(point, vb)) dots.push({ en: loc.en, zh: loc.zh, x: point[0], y: point[1] });
    else offFrame.push(loc);
  }

  const r = vb.w * INSET_RADIUS_RATIO;
  const inset = { cx: vb.x + vb.w - 1.8 * r, cy: vb.y + vb.h - 1.8 * r, r, dots: [] };
  const maldives = countries.features.find((f) => f.properties?.name === 'Maldives');
  const insetTarget =
    maldives ?? { type: 'Point', coordinates: offFrame.length ? [offFrame[0].lng, offFrame[0].lat] : [0, 0] };
  const insetProjection = geoMercator().fitExtent(
    [
      [inset.cx - 0.8 * r, inset.cy - 0.8 * r],
      [inset.cx + 0.8 * r, inset.cy + 0.8 * r],
    ],
    insetTarget,
  );

  const [first, ...rest] = offFrame;
  if (first) {
    const point = insetProjection([first.lng, first.lat]);
    inset.dots.push({ en: first.en, zh: first.zh, x: point[0], y: point[1] });
  }
  for (const loc of rest) {
    console.warn(`[map] location outside map frame and inset: ${loc.en}`);
  }

  return { vb, japanPath: path(japan), inset, dots };
}

async function main() {
  const repoRoot = new URL('..', import.meta.url).pathname;
  const require = createRequire(import.meta.url);
  const topo = require('world-atlas/countries-50m.json');
  const countries = topoFeature(topo, topo.objects.countries);
  const locations = JSON.parse(await readFile(`${repoRoot}/photos/locations.json`, 'utf8'));

  // Warn about photos whose location has no coordinates (they still render in
  // the grid; they just do not join the map).
  const known = new Set(locations.map((loc) => loc.en));
  const photos = JSON.parse(await readFile(`${repoRoot}/src/data/photos.json`, 'utf8'));
  for (const photo of photos) {
    const en = photo.location?.en;
    if (en && !known.has(en)) console.warn(`[map] no coordinates for photo location: ${en} (${photo.file})`);
  }

  const map = buildMapData({ countries, locations });
  const dataFile = `${repoRoot}/src/data/map.json`;
  await writeFile(dataFile, JSON.stringify(map, null, 2) + '\n');
  console.log(`[map] ${map.dots.length} dot(s) + ${map.inset.dots.length} inset dot(s) -> ${dataFile}`);
}

if (process.argv[1] && process.argv[1].endsWith('build-map.mjs')) {
  await main();
}
