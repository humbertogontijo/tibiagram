/**
 * A caption or a comment: plain text, line breaks kept. Links are clickable only from a character
 * the reader follows (ADR 0009: phishing is the main abuse in Tibia); from anyone else they show as
 * text.
 */
import { Fragment } from 'react'

const URL_RE = /\bhttps?:\/\/[^\s<>"']+/g

export function PostText({ text, trusted, className }: { text: string; trusted: boolean; className?: string }) {
  if (!text) return null
  const parts: (string | { url: string })[] = []
  let at = 0
  for (const m of text.matchAll(URL_RE)) {
    parts.push(text.slice(at, m.index), { url: m[0] })
    at = m.index! + m[0].length
  }
  parts.push(text.slice(at))
  return (
    <p className={`m-0 whitespace-pre-wrap break-words${className ? ` ${className}` : ''}`}>
      {parts.map((p, i) =>
        typeof p === 'string' ? (
          <Fragment key={i}>{p}</Fragment>
        ) : trusted ? (
          <a key={i} href={p.url} target="_blank" rel="noopener noreferrer nofollow ugc">
            {p.url}
          </a>
        ) : (
          <span key={i} className="text-muted-foreground break-all">
            {p.url}
          </span>
        ),
      )}
    </p>
  )
}
