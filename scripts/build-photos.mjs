import { readdir, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import sharp from 'sharp';

const WEB_LONG_EDGE = 1600;
const THUMB_LONG_EDGE = 640;
const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.tif', '.tiff', '.heic']);

function Bilingual(value) {
  return value ?? {};
}

async function loadCaptions(captionsFile) {
  try {
    return JSON.parse(await readFile(captionsFile, 'utf8'));
  } catch {
    return [];
  }
}

async function isNewer(output, source) {
  try {
    const [outStat, srcStat] = await Promise.all([stat(output), stat(source)]);
    return outStat.mtimeMs > srcStat.mtimeMs;
  } catch {
    return false;
  }
}

async function ensureVariant(source, output, longEdge, quality) {
  if (await isNewer(output, source)) return;
  await sharp(source)
    .rotate()
    .resize({ width: longEdge, height: longEdge, fit: 'inside', withoutEnlargement: true })
    .webp({ quality })
    .toFile(output);
}

export async function buildPhotos({ srcDir, captionsFile, webDir, thumbDir, dataFile }) {
  await mkdir(webDir, { recursive: true });
  await mkdir(thumbDir, { recursive: true });

  let sources = [];
  try {
    sources = (await readdir(srcDir)).filter((name) => IMAGE_EXTENSIONS.has(extname(name).toLowerCase()));
  } catch {
    sources = [];
  }
  sources.sort();

  const captions = await loadCaptions(captionsFile);
  const captionByFile = new Map(captions.map((caption) => [caption.file, caption]));
  const entries = [];

  for (const file of sources) {
    const stem = file.slice(0, -extname(file).length);
    const source = join(srcDir, file);
    const webOutput = join(webDir, `${stem}.webp`);
    const thumbOutput = join(thumbDir, `${stem}.webp`);
    await ensureVariant(source, webOutput, WEB_LONG_EDGE, 82);
    await ensureVariant(source, thumbOutput, THUMB_LONG_EDGE, 72);

    const caption = captionByFile.get(file);
    if (caption) captionByFile.delete(file);

    const meta = await sharp(webOutput).metadata();
    entries.push({
      file,
      web: `/photos/${stem}.webp`,
      thumb: `/photos/thumbs/${stem}.webp`,
      width: meta.width,
      height: meta.height,
      title: Bilingual(caption?.title),
      location: Bilingual(caption?.location),
      ...(caption?.year ? { year: caption.year } : {}),
      ...(caption?.trip ? { trip: caption.trip } : {}),
      _order: caption?.order,
    });
  }

  for (const [file] of captionByFile) {
    console.warn(`[photos] caption for missing file: ${file}`);
  }

  entries.sort((a, b) => {
    const aHas = a._order !== undefined;
    const bHas = b._order !== undefined;
    if (aHas && bHas) return a._order - b._order;
    if (aHas) return -1;
    if (bHas) return 1;
    return a.file.localeCompare(b.file);
  });
  const cleanEntries = entries.map(({ _order, ...rest }) => rest);

  await writeFile(dataFile, JSON.stringify(cleanEntries, null, 2) + '\n');
  return cleanEntries;
}

async function main() {
  const repoRoot = new URL('..', import.meta.url).pathname;
  const entries = await buildPhotos({
    srcDir: join(repoRoot, 'photos-src'),
    captionsFile: join(repoRoot, 'photos/captions.json'),
    webDir: join(repoRoot, 'public/photos'),
    thumbDir: join(repoRoot, 'public/photos/thumbs'),
    dataFile: join(repoRoot, 'src/data/photos.json'),
  });
  console.log(`[photos] ${entries.length} photo(s) processed`);
}

if (process.argv[1] && process.argv[1].endsWith('build-photos.mjs')) {
  await main();
}
