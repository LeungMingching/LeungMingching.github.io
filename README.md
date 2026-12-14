# LeungMingching.github.io

Personal website of Mingjing Liang (梁铭靖) — bilingual (English / 中文), built with [Astro](https://astro.build) and deployed to GitHub Pages.

## What's here

- **Home** (`/`, `/zh/`) — intro, featured work, recent photos and posts
- **CV** (`/cv`, `/zh/cv`) — printable resume + PDF download
- **Photos** (`/photos`, `/zh/photos`) — photography gallery with lightbox
- **Blog** (`/blog`, `/zh/blog`) — mixed-language posts with tags and [RSS](/rss.xml)

English is the default language; Chinese lives under `/zh/…`. The language toggle in the header switches between them.

## Commands

```bash
npm install        # first time only
npm run dev        # dev server at http://localhost:4321
npm run build      # production build into dist/
npm run preview    # preview the production build
npm test           # run the vitest suite
npm run photos     # process originals in photos-src/ (see below)
```

## Writing a post

Drop a Markdown file into `src/content/blog/` with this frontmatter:

```yaml
---
title: Hello, world
description: One-line summary (optional)
pubDate: 2026-12-15
tags: [tech]
lang: en          # or zh — posts stay in the language you write them
translationKey: hello   # optional: same key on an EN and a ZH post cross-links them
draft: true       # optional: omit from listings until you remove this
---
```

## Adding photos

1. Copy originals (jpg/png/heic/…) into `photos-src/` (git-ignored — never committed).
2. Add captions in `photos/captions.json`:

```json
[
  { "file": "IMG_1234.jpg", "title": { "en": "Dusk", "zh": "暮色" },
    "location": { "en": "Guangzhou", "zh": "广州" }, "year": 2025, "order": 1 }
]
```

3. Run `npm run photos` — this compresses each photo to a ≤1600px webp plus a 640px thumbnail into `public/photos/` and writes the gallery index to `src/data/photos.json`.
4. Commit `public/photos/`, `src/data/photos.json`, and `photos/captions.json`.

Photos without captions are included with an empty caption; caption `order` sorts the gallery.

## Deployment

Pushing to `main` triggers [.github/workflows/deploy.yml](.github/workflows/deploy.yml), which builds and deploys to GitHub Pages. The site stays live at https://leungmingching.github.io.
