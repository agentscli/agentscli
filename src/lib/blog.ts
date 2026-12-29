import { getCollection, type CollectionEntry } from 'astro:content';

// Number of posts shown per blog listing page.
export const PAGE_SIZE = 10;

export type BlogPost = CollectionEntry<'blog'> & {
  data: { date: Date; category?: string; wordCount?: number };
};

// All blog routes, including tags and RSS, exclude undated posts and drafts.
export async function getBlogPosts() {
  const posts = await getCollection('blog', (post): post is BlogPost =>
    Boolean(post.data.date) && !post.data.draft
  );
  return posts.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

// Unique tags across all posts, for the filter pills.
export function getAllTags(posts: BlogPost[]): string[] {
  return [...new Set(posts.flatMap(p => p.data.tags ?? []))];
}

const authors: Record<string, { name: string; initials: string; title: string }> = {
  sourabh: { name: 'Sourabh Kushwah', initials: 'SO', title: 'Software Engineer' },
  sanjay: { name: 'Sanjay Kushwah', initials: 'SA', title: 'Software Engineer' },
};

export function getAuthor(author: BlogPost['data']['authors']) {
  if (typeof author === 'string' && author) {
    return authors[author] ?? { name: author, initials: '??', title: '' };
  }
  if (author && typeof author === 'object' && !Array.isArray(author)) {
    const initials = author.name.split(' ').map(n => n[0]).join('').toUpperCase();
    return { name: author.name, initials, title: author.title ?? '' };
  }
  return { name: 'Unknown', initials: '??', title: '' };
}

export const blogDate = new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', year: 'numeric',
});

// Build the /blog URL for a given 1-indexed page (page 1 => /blog/).
export function pageUrl(page: number): string {
  return page <= 1 ? '/blog/' : `/blog/${page}/`;
}
