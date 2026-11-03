// Reputation rules. Pure functions so they are easy to test and so every peer
// computes exactly the same numbers inside Autobase's apply.
//
// Only pseudonyms have reputation. Burner posts are allowed, but they start
// and stay at zero, and burners can't vote. Votes are where Sybils hurt, and a
// pseudonym is one per vetted member.
//
// A vote counts for more when the voter has a record of being right, but the
// weight grows with the log of reputation and is capped, so a few old accounts
// can't settle every post on their own.

export const CONFIRM_AT = 3
export const DISPUTE_AT = -3
export const MAX_WEIGHT = 4

export const STANCES = ['confirm', 'dispute']

// 1 for a new pseudonym, then +1 for every doubling of reputation, up to MAX_WEIGHT.
export function voteWeight(reputation) {
  const r = Math.max(0, Math.trunc(reputation))
  const bits = r === 0 ? 0 : Math.floor(Math.log2(r + 1))
  return Math.min(MAX_WEIGHT, 1 + bits)
}

export function statusOf(score) {
  if (score >= CONFIRM_AT) return 'confirmed'
  if (score <= DISPUTE_AT) return 'disputed'
  return 'open'
}

// Returns the post's new score and status, and how much the author's
// reputation moves. Integers only, so peers never disagree on rounding.
export function tallyVote(post, stance, voterReputation) {
  const weight = voteWeight(voterReputation)
  const delta = stance === 'confirm' ? weight : -weight
  const score = post.score + delta
  return { score, status: statusOf(score), weight, authorDelta: post.author ? delta : 0 }
}
