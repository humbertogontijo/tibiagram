/**
 * Where a player's public profile is (ADR 0009, `pages/Profile.tsx`): `/c/<world>/<name>` for a
 * character (found by the signer's label), `/p/<npub or hex>` for a key. Other players' pages, so
 * names in the URL are fine (the player's own character is picked in the account menu, never by URL).
 */
export const characterProfileHref = (world: string, name: string) => `/c/${encodeURIComponent(world.trim())}/${encodeURIComponent(name.trim())}`

/** A character's profile: its world and name. */
export const profileHref = (c: { world: string; name: string }) => characterProfileHref(c.world, c.name)

/** A key's profile (hex or npub). */
export const keyProfileHref = (key: string) => `/p/${encodeURIComponent(key)}`
