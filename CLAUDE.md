# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Bilingual (English/中文) personal website of Mingjing Liang, built with **Astro 5 + Tailwind CSS v4**, deployed to GitHub Pages (https://leungmingching.github.io) from `main` on every push via `.github/workflows/deploy.yml`.

## Commands

```bash
npm run dev       # dev server at http://localhost:4321
npm run build     # production build into dist/
npm run preview   # serve the production build
npm test          # vitest suite (tests/)
npm run photos    # compress photos-src/ originals -> public/photos/ + src/data/photos.json
npm run map       # rebuild src/data/map.json (world-atlas -> projected SVG map data for PhotoMap)
```

## Architecture

**i18n is prefix-based, not mirrored pages.** English is the default locale and is *unprefixed*; Chinese lives under `/zh/…`. The two never share component code for chrome strings: every user-visible chrome string goes through `t(locale, key)` from `src/i18n/utils.ts` with keys/dictionaries in `src/i18n/ui.ts` — never hardcode locale ternaries in components. Blog post *content* is exempt (each post stays in the language it was written).

- **`src/layouts/Base.astro`** is the only layout: head, favicons, inline no-FOUC dark-mode script, Header/Footer. Takes `{title, description, locale, translationUrl?}`. The optional `translationUrl` overrides the header's language toggle — used on blog post pages so the toggle never fabricates a `/zh/blog/<slug>` for a post with no translation.
- **Pages** are locale-mirrored route files: `src/pages/*.astro` (en) and `src/pages/zh/*.astro` (zh), mostly thin wrappers delegating to shared components in `src/components/` that take a `locale` prop. Blog posts are the exception: one mixed post stream (post pages at `/blog/<slug>` render chrome in the post's own `lang` — `locale = post.data.lang` in `[slug].astro`).
- **Content collections** (`src/content.config.ts`): `blog` (glob over `src/content/blog/`, schema: title/description/pubDate/tags/lang/translationKey/draft) and `cv` (glob over `src/content/cv/`, schema: title/pdf — ids `en` and `zh`, fetched with `getEntry('cv', locale)`).
- **Blog logic** in `src/lib/blog.ts` (unit-tested in `tests/blog.test.ts`): `getSortedPosts` (non-draft, date desc), `getAllTags`, `findTranslation` (pairs posts by `translationKey` + differing `lang` — antfu-style per-post language).
- **Photo pipeline**: originals go in `photos-src/` (git-ignored, never committed); `scripts/build-photos.mjs` (unit-tested in `tests/build-photos.test.ts` against synthetic sharp fixtures) compresses to ≤1600px webp + 640px thumb in `public/photos/` and writes the gallery index `src/data/photos.json` (always exists — `[]` when empty; gallery and homepage photo strip must handle empty gracefully). Captions live in `photos/captions.json` (bilingual `title`/`location`/`year`/`order`); missing-file captions warn+skip, uncaptioned photos show empty caption.
- **Design tokens** are CSS variables in `src/styles/global.css` (`--bg --fg --muted --accent --font-display --font-body`, light on `:root`, dark on `.dark`). Fonts: Fraunces (variable) for Latin display, Noto Serif SC (思源宋体) for Chinese headings, Noto Sans SC (思源黑体) for Chinese body — all self-hosted via `@fontsource` (unicode-range chunked, no CDN); Latin body is system sans. Dark mode = `.dark` class on `<html>`, set by an inline `<head>` script before paint (no FOUC), persisted in `localStorage('theme')`. Tailwind dark variant is custom: `@custom-variant dark (&:where(.dark, .dark *))`. Custom CSS must live inside `@layer base` — unlayered rules beat all Tailwind utilities in the v4 cascade and caused a site-wide link-color bug once.

## Conventions

- No runtime requests to external CDNs (mainland-China audience): fonts via npm `@fontsource-*` packages, icons inline SVG, no analytics.
- The zh UI strings, homepage bio, `featured.json` summaries, and `src/content/cv/zh.md` were Claude-drafted — the site owner is the authority on Chinese copy; keep changes to it minimal without their review.
- Old Jekyll site: this repo was migrated from the acad-homepage Jekyll template (Dec 2026). The pre-Astro history lives in git history on `main` before the merge commit.
