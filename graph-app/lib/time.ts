/** The database stores UTC without a zone ("2026-01-31 08:00:00"), which browsers would read as local time. */
export function parseTime(value: string): Date {
  return new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(value) ? `${value.replace(" ", "T")}Z` : value);
}

/** "today", "yesterday", "5 days ago", "3 months ago". */
export function ago(value: string): string {
  const days = Math.floor((Date.now() - parseTime(value).getTime()) / 86_400_000);
  if (Number.isNaN(days)) return "unknown";
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  if (days < 365) return months === 1 ? "a month ago" : `${months} months ago`;
  const years = Math.floor(days / 365);
  return years === 1 ? "a year ago" : `${years} years ago`;
}
