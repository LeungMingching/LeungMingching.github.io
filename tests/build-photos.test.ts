import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { buildPhotos } from '../scripts/build-photos.mjs';

let base;
let srcDir;
let webDir;
let thumbDir;
let dataFile;
let captionsFile;

async function setup() {
  base = await mkdtemp(join(tmpdir(), 'photos-test-'));
  srcDir = join(base, 'src');
  webDir = join(base, 'web');
  thumbDir = join(base, 'thumbs');
  dataFile = join(base, 'photos.json');
  captionsFile = join(base, 'captions.json');
  for (const dir of [srcDir, webDir, thumbDir]) await mkdir(dir, { recursive: true });
  await writeFile(captionsFile, '[]');
}

async function makeSourceImage(name: string, width: number, height: number) {
  const buffer = await sharp({
    create: { width, height, channels: 3, background: { r: 128, g: 64, b: 32 } },
  })
    .jpeg()
    .toBuffer();
  await writeFile(join(srcDir, name), buffer);
}

beforeEach(setup);
afterEach(async () => {
  await rm(base, { recursive: true, force: true });
});

describe('buildPhotos', () => {
  it('returns [] and writes [] to dataFile when srcDir is empty', async () => {
    const entries = await buildPhotos({ srcDir, captionsFile, webDir, thumbDir, dataFile });
    expect(entries).toEqual([]);
    expect(JSON.parse(await readFile(dataFile, 'utf8'))).toEqual([]);
  });

  it('compresses a 2000x1000 jpg to long-edge 1600 web entry plus a 640 thumb', async () => {
    await makeSourceImage('shot.jpg', 2000, 1000);
    const entries = await buildPhotos({ srcDir, captionsFile, webDir, thumbDir, dataFile });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ file: 'shot.jpg', width: 1600, height: 800 });
    expect(entries[0].web).toMatch(/\.webp$/);
    expect(entries[0].thumb).toMatch(/thumbs\/shot\.webp$/);
    const webMeta = await sharp(join(webDir, 'shot.webp')).metadata();
    const thumbMeta = await sharp(join(thumbDir, 'shot.webp')).metadata();
    expect(webMeta.width).toBe(1600);
    expect(thumbMeta.width).toBe(640);
  });

  it('warns and skips a caption whose file is missing; includes uncaptioned photos with empty captions', async () => {
    await makeSourceImage('solo.jpg', 800, 600);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await writeFile(
      captionsFile,
      JSON.stringify([{ file: 'ghost.jpg', title: { en: 'Ghost' }, location: {}, order: 1 }]),
    );
    const entries = await buildPhotos({ srcDir, captionsFile, webDir, thumbDir, dataFile });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('ghost.jpg'));
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ file: 'solo.jpg', title: {}, location: {} });
    warn.mockRestore();
  });

  it('passes through an optional bilingual trip and omits the key when absent', async () => {
    await makeSourceImage('trip.jpg', 800, 600);
    await makeSourceImage('notrip.jpg', 800, 600);
    await writeFile(
      captionsFile,
      JSON.stringify([
        { file: 'trip.jpg', title: { en: 'T' }, location: {}, trip: { en: 'West Sichuan', zh: '川西' } },
      ]),
    );
    const entries = await buildPhotos({ srcDir, captionsFile, webDir, thumbDir, dataFile });
    expect(entries.find((e) => e.file === 'trip.jpg')).toMatchObject({ trip: { en: 'West Sichuan', zh: '川西' } });
    expect(entries.find((e) => e.file === 'notrip.jpg')).not.toHaveProperty('trip');
  });

  it('orders captioned photos by caption order asc, then uncaptioned by filename; dangling captions never appear', async () => {
    await makeSourceImage('alpha.jpg', 800, 600);
    await makeSourceImage('beta.jpg', 800, 600);
    await makeSourceImage('gamma.jpg', 800, 600);
    await writeFile(
      captionsFile,
      JSON.stringify([
        { file: 'gamma.jpg', title: { en: 'G' }, location: {}, order: 2 },
        { file: 'beta.jpg', title: { en: 'B' }, location: {}, order: 1 },
        { file: 'ghost.jpg', title: { en: 'X' }, location: {}, order: 0 },
      ]),
    );
    const entries = await buildPhotos({ srcDir, captionsFile, webDir, thumbDir, dataFile });
    expect(entries.map((e) => e.file)).toEqual(['beta.jpg', 'gamma.jpg', 'alpha.jpg']);
  });
});
