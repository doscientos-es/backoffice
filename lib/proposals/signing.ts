/** A public signature must be possible before we offer an in-person handoff. */
export function canSignProposal(
  status: string,
  visible: boolean | null,
  validUntil: string | null,
  now = new Date(),
): boolean {
  return (
    visible !== false &&
    (status === 'sent' || status === 'viewed') &&
    (!validUntil || validUntil >= now.toISOString().slice(0, 10))
  )
}
