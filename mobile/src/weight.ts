// Same rule as lib/reputation.js voteWeight, kept here so the app bundle
// doesn't pull in the peer code while the UI is built on sample data.
export function voteWeight(reputation: number) {
  const r = Math.max(0, Math.trunc(reputation))
  return Math.min(4, 1 + (r === 0 ? 0 : Math.floor(Math.log2(r + 1))))
}
