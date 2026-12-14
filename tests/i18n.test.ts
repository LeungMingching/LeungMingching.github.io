import { describe, expect, it } from 'vitest';
import { t, getLocalizedPath } from '../src/i18n/utils';
import { ui } from '../src/i18n/ui';

describe('t', () => {
  it('returns the en string for a key', () => {
    expect(t('en', 'nav.cv')).toBe('CV');
  });

  it('returns the zh string for the same key', () => {
    expect(t('zh', 'nav.cv')).toBe('简历');
  });

  it('zh dictionary has exactly the same keys as en', () => {
    expect(Object.keys(ui.zh).sort()).toEqual(Object.keys(ui.en).sort());
  });
});

describe('getLocalizedPath', () => {
  it('adds the zh prefix to an en path', () => {
    expect(getLocalizedPath('/cv', 'zh')).toBe('/zh/cv');
  });

  it('strips the zh prefix for en', () => {
    expect(getLocalizedPath('/zh/cv', 'en')).toBe('/cv');
  });

  it('localizes the root path to zh', () => {
    expect(getLocalizedPath('/', 'zh')).toBe('/zh/');
  });

  it('un-localizes the zh root path', () => {
    expect(getLocalizedPath('/zh/', 'en')).toBe('/');
  });

  it('handles nested paths', () => {
    expect(getLocalizedPath('/blog/tag/astro', 'zh')).toBe('/zh/blog/tag/astro');
  });

  it('leaves a path unchanged when it is already in the target locale (zh)', () => {
    expect(getLocalizedPath('/zh/blog', 'zh')).toBe('/zh/blog');
  });

  it('leaves a path unchanged when it is already in the target locale (en)', () => {
    expect(getLocalizedPath('/cv', 'en')).toBe('/cv');
  });
});
