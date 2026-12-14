import rss from '@astrojs/rss';
import { getCollection } from 'astro:content';
import { getSortedPosts } from '../lib/blog';
import { site } from '../site';

export async function GET(context) {
  const posts = getSortedPosts(await getCollection('blog'));
  return rss({
    title: 'Mingjing Liang — Blog',
    description: 'Writing on autonomous driving, photography, and life.',
    site: context.site ?? site,
    items: posts.map((post) => ({
      title: post.data.title,
      description: post.data.description,
      pubDate: post.data.pubDate,
      link: `/blog/${post.id}/`,
    })),
  });
}
