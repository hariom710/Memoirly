# Rich text editor decision

## Evaluation (reviewed before selection)

| Criterion | Tiptap 3 (selected) | Lexical | Markdown textarea + parser |
|---|---|---|---|
| Bundle / installer impact | +~562 KB raw JS in the local/Tauri bundle; still far below the 30 MB installer gate | Comparable core cost plus several plugins; more custom wiring | Smallest, but not a true WYSIWYG editor |
| Security | Schema-driven ProseMirror document; no raw HTML is executed; Markdown is sanitized with DOMPurify before parsing; no Image/Link extensions enabled | Safe if configured carefully; more custom surface | Safe only with a strict sanitizer and no rendered HTML |
| Licensing | MIT | MIT | Depends on parser/sanitizer (MIT) |
| Accessibility | Mature keyboard navigation and ARIA support | Good | Native textarea only |
| Markdown compatibility | Official `@tiptap/markdown` extension, both directions | Plugin ecosystem | Native |
| Maintenance | Actively maintained, version 3.35.1 | Actively maintained | Varies |
| Offline | Fully local imports, no CDN | Fully local | Fully local |
| Tauri WebView | Standard DOM/contenteditable; no exotic APIs | Standard DOM | Standard DOM |

Tiptap was chosen because it is a real WYSIWYG editor with the required formatting, has an official Markdown extension that round-trips the canonical format, and a permissive license. The installer gate remains 30 MB; the increase is documented rather than hidden.

## Canonical representation

`contentFormat: 'markdown-v1'` is stored inside the encrypted entry. Markdown is the canonical body; rich mode is an editing view. Switching modes preserves the same string, and `apps/web/test/markdown.test.ts` verifies round-tripping of headings, emphasis, strikethrough, inline code, lists, blockquotes, code blocks and tables.

## Safety rules

- Raw HTML tags and `javascript:`, `data:` and `vbscript:` link targets are removed by `sanitizeMarkdown` before the editor parses content.
- No `Image` or `Link` extension is enabled, so journal content cannot trigger automatic remote resource loads.
- The editor schema rejects scripts and unknown nodes; entry previews in lists render as React text, never `innerHTML`.
- All editor content lives only in React state and encrypted storage (vault or ciphertext API blob). No plaintext editor state is persisted.

## Measured builds after this increment

| Asset | Size (raw) |
|---|---:|
| Server `main` chunk | 1,541,539 bytes |
| Local/Tauri `local` chunk | 883,293 bytes |

Bundle separation check still passes. No installer size gate change was made.
