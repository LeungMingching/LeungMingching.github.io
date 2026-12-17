import { describe, expect, it } from 'vitest';
import { findTranslation, getSortedPosts, getAllTags, groupPostsByYear } from '../src/lib/blog';

type PostLike = {
  id: string;
  data: {
    lang: 'en' | 'zh';
    translationKey?: string;
    draft?: boolean;
    pubDate: Date;
    tags?: string[];
  };
};

function makePost(id: string, data: PostLike['data']): PostLike {
  return { id, data };
}

describe('findTranslation', () => {
  const en = makePost('hello', { lang: 'en', translationKey: 'hello', pubDate: new Date('2026-01-01') });
  const zh = makePost('ni-hao', { lang: 'zh', translationKey: 'hello', pubDate: new Date('2026-01-02') });

  it('returns the other-language post sharing a translationKey', () => {
    expect(findTranslation([en, zh] as never, en as never)?.id).toBe('ni-hao');
    expect(findTranslation([en, zh] as never, zh as never)?.id).toBe('hello');
  });

  it('returns undefined for a post with no translationKey', () => {
    const lone = makePost('lone', { lang: 'en', pubDate: new Date() });
    expect(findTranslation([en, lone] as never, lone as never)).toBeUndefined();
  });

  it('returns undefined when a translationKey matches only same-language posts', () => {
    const en2 = makePost('hello-2', { lang: 'en', translationKey: 'solo', pubDate: new Date() });
    expect(findTranslation([en2] as never, en2 as never)).toBeUndefined();
  });

  it('never returns the post itself', () => {
    expect(findTranslation([en] as never, en as never)).toBeUndefined();
  });

  it('returns undefined when no posts match', () => {
    const a = makePost('a', { lang: 'en', translationKey: 'x', pubDate: new Date() });
    const b = makePost('b', { lang: 'en', translationKey: 'y', pubDate: new Date() });
    expect(findTranslation([b] as never, a as never)).toBeUndefined();
  });

  it('ignores a draft translation pair — never links to an unpublished page', () => {
    const published = makePost('hello', { lang: 'en', translationKey: 'hello', pubDate: new Date() });
    const draftPair = makePost('ni-hao', { lang: 'zh', translationKey: 'hello', pubDate: new Date(), draft: true });
    expect(findTranslation([published, draftPair] as never, published as never)).toBeUndefined();
  });
});

describe('getSortedPosts', () => {
  it('filters out drafts and sorts by pubDate descending', () => {
    const older = makePost('older', { lang: 'en', pubDate: new Date('2026-01-01') });
    const newer = makePost('newer', { lang: 'zh', pubDate: new Date('2026-03-01') });
    const draft = makePost('draft', { lang: 'en', pubDate: new Date('2026-02-01'), draft: true });
    const result = getSortedPosts([older, draft, newer] as never);
    expect(result.map((p: { id: string }) => p.id)).toEqual(['newer', 'older']);
  });
});

describe('getAllTags', () => {
  it('returns unique sorted tags from non-draft posts', () => {
    const a = makePost('a', { lang: 'en', pubDate: new Date(), tags: ['tech', 'photography'] });
    const b = makePost('b', { lang: 'zh', pubDate: new Date(), tags: ['tech', '生活'] });
    const draft = makePost('d', { lang: 'en', pubDate: new Date(), draft: true, tags: ['ghost'] });
    expect(getAllTags([a, b, draft] as never)).toEqual(['tech', 'photography', '生活'].sort());
  });
});

describe('groupPostsByYear', () => {
  it('groups by pubDate year, years descending, posts in input order', () => {
    const a = makePost('a', { lang: 'en', pubDate: new Date('2026-03-01') });
    const b = makePost('b', { lang: 'zh', pubDate: new Date('2025-07-01') });
    const c = makePost('c', { lang: 'en', pubDate: new Date('2026-01-01') });
    const groups = groupPostsByYear([a, b, c] as never);
    expect(groups).toEqual([
      { year: 2026, posts: [a, c] },
      { year: 2025, posts: [b] },
    ]);
  });

  it('returns [] for empty input', () => {
    expect(groupPostsByYear([] as never)).toEqual([]);
  });
});
