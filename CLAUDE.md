# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Personal website of Mingjing Liang, deployed to GitHub Pages (https://leungmingching.github.io) from the `main` branch on every push. It is the **acad-homepage** Jekyll academic-CV template: a single long landing page assembling Markdown "sections".

## Commands

```bash
bundle exec jekyll serve --livereload   # local dev server (also: ./run_server.sh)
bundle exec jekyll build                 # production build into _site/
```

No tests or linter. Deployment is automatic via [.github/workflows/jekyll.yml](.github/workflows/jekyll.yml) (Ruby 3.1, `github-pages` gem group).

## Architecture

- **Everything on the landing page is composed in `_pages/about.md`** via `{% include_relative sections/X.md %}` — the page's real content lives in `_pages/sections/` (intro, education, work, project, publication, award). Edit sections there, not in about.md.
- **One layout**: `_layouts/default.html`; shared chrome in `_includes/` (masthead, sidebar, author-profile). Nav links in `_data/navigation.yml` are anchors into the single page (`/#about-me` etc.) — adding a section means adding both a section file and a nav anchor.
- **Config**: `_config.yml` holds author info, social links, and the CV PDF path (`assets/files/mingjing.liang_cv.pdf`). Note `repository:` still points at the upstream template repo — the Google Scholar stats include builds its CDN URL from it.
- **Google Scholar citations**: `.github/workflows/google_scholar_crawler.yaml` runs daily, pushes `google_scholar_crawler/results/*.json` to the `google-scholar-stats` branch; the sidebar include fetches those JSON badges from jsDelivr/raw.githubusercontent keyed by `site.repository`. Requires the `GOOGLE_SCHOLAR_ID` repo secret (currently unset, so no citation badges show).
- **Styles**: `_sass/` partials built on the "minimal-mistakes"-style setup with vendor libs (breakpoint, susy, font-awesome, magnific-popup) — images in `images/`, other static assets in `assets/`.

## Refactor in progress (as of 2026-12-14)

The site is being redesigned from academic-CV-only into a full bilingual (中文/English) personal site: professional/CV content + photography gallery + blog. Requirements gathering and stack decision (refactor Jekyll vs rebuild in Astro) are in progress — check with the user on the current state before large changes.
