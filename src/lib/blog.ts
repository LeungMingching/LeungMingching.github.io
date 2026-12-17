import type { CollectionEntry } from 'astro:content';

export type BlogPost = CollectionEntry<'blog'>;

export function getSortedPosts(posts: BlogPost[]): BlogPost[] {
  return posts
    .filter((post) => !post.data.draft)
    .sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
}

export function getAllTags(posts: BlogPost[]): string[] {
  const tags = new Set<string>();
  for (const post of posts) {
    if (post.data.draft) continue;
    for (const tag of post.data.tags) tags.add(tag);
  }
  return [...tags].sort();
}

export function groupPostsByYear(posts: BlogPost[]): Array<{ year: number; posts: BlogPost[] }> {
  const byYear = new Map<number, BlogPost[]>();
  for (const post of posts) {
    const year = post.data.pubDate.getFullYear();
    if (!byYear.has(year)) byYear.set(year, []);
    byYear.get(year)!.push(post);
  }
  return [...byYear.entries()]
    .sort(([a], [b]) => b - a)
    .map(([year, yearPosts]) => ({ year, posts: yearPosts }));
}

export function findTranslation(posts: BlogPost[], post: BlogPost): BlogPost | undefined {
  const key = post.data.translationKey;
  if (!key) return undefined;
  return posts.find(
    (other) =>
      !other.data.draft &&
      other !== post &&
      other.data.translationKey === key &&
      other.data.lang !== post.data.lang,
  );
}
