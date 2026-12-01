import DOMPurify from 'dompurify';

/**
 * Remove raw HTML and executable URLs from Markdown before it is parsed by the
 * editor. Tiptap's schema also rejects unsafe nodes; this is the first layer.
 */
export function sanitizeMarkdown(input: string): string {
  const withoutHtml = DOMPurify.sanitize(input, { ALLOWED_TAGS: [], ALLOWED_ATTR: [] });
  return withoutHtml.replace(/!?\[([^\]]*)\]\(([^)]+)\)/g, (whole, text: string, url: string) => {
    const trimmed = url.trim().toLowerCase();
    return /^(javascript|data|vbscript):/.test(trimmed) ? text : whole;
  });
}

/** Canonical content marker stored with rich-text entries. */
export const CONTENT_FORMAT = 'markdown-v1';
