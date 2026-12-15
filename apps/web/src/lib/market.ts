/**
 * How the Market tool shows prices: gold the way players write it ("542k", "11.85kk"), and how old
 * a price is. TibiaMarket's worlds go weeks or months between reads, so age is shown on every price.
 */

/** A value older than this is shown as stale. */
export const STALE_MS = 7 * 86_400_000

export const isStale = (at: number, now: number) => now - at > STALE_MS

/** Gold as players write it: exact below 10k, then "k" and "kk" (millions), with up to two decimals. */
export function goldShort(n: number, locale?: string): string {
  const num = (x: number, digits: number) => x.toLocaleString(locale, { maximumFractionDigits: digits })
  if (Math.abs(n) < 10_000) return num(n, 0)
  if (Math.abs(n) < 1_000_000) return `${num(n / 1000, n < 100_000 ? 1 : 0)}k`
  return `${num(n / 1_000_000, 2)}kk`
}

/** "3 hours ago", "32 days ago", "just now". */
export function ageText(at: number, now: number, locale?: string): string {
  const fmt = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  const min = Math.round((at - now) / 60_000)
  if (Math.abs(min) < 60) return fmt.format(min, 'minute')
  const hours = Math.round(min / 60)
  if (Math.abs(hours) < 36) return fmt.format(hours, 'hour')
  return fmt.format(Math.round(hours / 24), 'day')
}
