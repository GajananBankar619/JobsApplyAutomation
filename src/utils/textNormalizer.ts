// ABOUTME: Text normalization helpers for cleaning job descriptions and HTML content.
// ABOUTME: Strips tags, collapses whitespace, and lowercases for keyword matching.

export function stripHtml(text: string): string {
  return text.replace(/<[^>]*>/g, " ");
}

export function normalizeWhitespace(text: string): string {
  return text.replace(/[\s\r\n]+/g, " ");
}

export function normalizeText(text: string): string {
  return normalizeWhitespace(stripHtml(text)).toLowerCase().trim();
}
