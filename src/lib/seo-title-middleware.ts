// Search titles for Starlight routes. Rewrites <title> and og:title only; the
// h1, sidebar label and pagination keep the short on-page `title`.
//
// - A page with `seoTitle` in its frontmatter uses that.
// - A course page without one gets its tool name in front, unless the title
//   already names the tool. Several courses share lesson titles such as
//   "Getting started", and the bare title does not say which tool it covers.
import { defineRouteMiddleware } from '@astrojs/starlight/route-data';

const COURSE_TOOLS: Record<string, string> = {
  'claude-code': 'Claude Code',
  codex: 'Codex',
  copilot: 'Copilot',
  cursor: 'Cursor',
  opencode: 'OpenCode',
  pi: 'Pi',
};

function searchTitle(id: string, title: string, seoTitle?: string): string {
  if (seoTitle) return seoTitle;
  const [section, course] = id.split('/');
  const tool = section === 'course' && course ? COURSE_TOOLS[course] : undefined;
  if (!tool || new RegExp(`\\b${tool}\\b`).test(title)) return title;
  return `${tool}: ${title}`;
}

export const onRequest = defineRouteMiddleware((context) => {
  const { id, entry, head, siteTitle } = context.locals.starlightRoute;
  const { title, seoTitle } = entry.data;
  const next = searchTitle(id, title, seoTitle);
  if (next === title) return;

  for (const tag of head) {
    if (tag.tag === 'title') tag.content = `${next} | ${siteTitle}`;
    if (tag.tag === 'meta' && tag.attrs?.property === 'og:title') tag.attrs.content = next;
  }
});
