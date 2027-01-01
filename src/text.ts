/**
 * Text from outside, ready to be shown as text. Signs nobody can see are taken out, because some of them turn the reading direction around.
 * Two of them join letters in Persian and Hindi, so they stay.
 */
export function clean(text: string | undefined, most = 300): string | null {
  if (text === undefined) return null;
  const seen = text
    .slice(0, most * 4)
    .replace(/[\p{Cc}\p{Cf}]/gu, (c) => (c === '\u200C' || c === '\u200D' ? c : ' '))
    .replace(/\s+/g, ' ')
    .trim();
  if (!seen) return null;
  return seen.length > most ? `${seen.slice(0, most).trimEnd()}…` : seen;
}
