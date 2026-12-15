/**
 * Text copied for a party-finder row: paste it into Tibia's chat to open a private message
 * (`*Name* message`). An empty message copies only the name (no stars), so the player can still
 * paste a name alone.
 */

export function partyPmText(name: string, message: string): string {
  const msg = message.trim()
  return msg ? `*${name}* ${msg}` : name
}
