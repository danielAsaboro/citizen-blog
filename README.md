# Citizen Blog

Citizens report how politicians handle public money. Reports are anonymous or pseudonymous, other citizens confirm or dispute them, and a pseudonym that keeps being right earns reputation. No server: every reader holds a copy, so a post survives its author going quiet.

Research prototype. Unaudited. Not safe yet for anyone a state or a cartel is looking for (see [Limits](#limits)).

## How it works

```
 editors (Autobase writers)        citizens (never added as writers)
   add-member, remove-member         report / vote, appended as optimistic blocks
   day                               each carrying a Semaphore proof
          \                                   /
           \                                 /
            Autobase log, linearised on every peer
                         |
            apply(): check proof, then host.ackWriter()
                         |
            Hyperbee view: posts, votes, reputation, politician totals
```

- **Membership.** Editors vet people face to face and publish each member's Semaphore commitment. The list and its Merkle roots live in the view. Removing a member retires every old root, so a seized phone can't keep posting.
- **Optimistic writes.** Citizens are never added to the Autobase. They append with `{ optimistic: true }`, and `apply` only calls `host.ackWriter()` when the proof checks out. Anything else is dropped by every peer, and Autobase undoes what apply wrote for it. See Autobase's README and `test/optimistic.js`.
- **Two ways to post.**
  - *Pseudonym:* proof scope is fixed per blog, so Semaphore returns the same nullifier every time. That nullifier is the pseudonym. It builds reputation, but readers can't tell which member it is. The writer core key is derived from the member's secret.
  - *Burner:* Testigo's per-day, per-slot proofs and a throwaway key per post. Unlinkable to the pseudonym or to other burners, no reputation, 3 a day.
- **Reputation.** A vote weighs `1 + floor(log2(1 + reputation))`, capped at 4. A post is confirmed at +3 and disputed at -3, and the author's reputation moves by each vote's weight. Only pseudonyms vote, one vote per post, never on their own posts.
- **Money.** Each claim is an asset, contract, budget line, donation or expense, in whole minor units with a currency and the SHA-256 of the source document. Politician totals keep *reported* and *confirmed* separately; confirmed only counts posts the community has backed.

The anonymous authorship code is shared with Testigo: this package depends on `../testigo/packages/authorship` rather than copying it. The pseudonym mode in `lib/pseudonym.js` is the part to move into that package once both projects settle on it.

## Run it

Needs Node 20+ and Testigo checked out next to this folder.

```bash
npm --prefix ../testigo install
npm run fetch-artifacts
npm install
npm test
```

`fetch-artifacts` downloads the Semaphore circuit (about 5 MB) once. Proving refuses to download it on the fly, because that would leak the citizen's IP.

The CLI, three terminals:

```bash
npx citizen-blog create --dir .ed            # prints the blog key, keeps seeding
npx citizen-blog identity --dir .alice       # prints Alice's commitment
npx citizen-blog add-member <commitment> --dir .ed
npx citizen-blog day --dir .ed
npx citizen-blog report <blog-key> report.json --dir .alice
npx citizen-blog feed <blog-key>
```

## Layout

| File | What it does |
| --- | --- |
| `lib/blog.js` | `CitizenBlog`: the Autobase and every read. No prover, so it runs on iOS |
| `lib/citizen.js` | `Citizen`: a member's pseudonym and burner posts, with proofs |
| `lib/view.js` | `apply`: editor ops, proof checks, votes, totals |
| `lib/verify.js` | Every proof check, scopes and messages, with no snarkjs |
| `lib/groth16.js` | Semaphore's Groth16 check on `@noble/curves`, pure JavaScript |
| `lib/pseudonym.js` | Pseudonym proofs and the derived writer key pair |
| `mobile/` | iPad and iPhone app: a Bare worklet runs `CitizenBlog`, React Native draws it |
| `lib/reputation.js` | Vote weight and status thresholds, pure functions |
| `lib/report.js` | Report and vote validation, canonical hashing, claim totals |
| `bin/citizen-blog.js` | CLI over Hyperswarm |

## On iPad

`mobile/` is an Expo app with the peer in a Bare worklet. It joins a blog, checks every proof itself, shows reports, votes and totals as they arrive, and seeds the blog to other peers.

It can't post or vote yet. iOS runs Bare's V8 without a JIT, which turns WebAssembly off, and snarkjs needs WebAssembly to prove. Checking proofs works because `lib/groth16.js` does it in plain JavaScript, and every peer uses it so they always agree. Posting from a phone needs a native prover such as rapidsnark.

```bash
cd mobile && npm install && npm run prebuild
```

Then build `ios/CitizenBlog.xcworkspace` for the device. Open a blog with `citizenblog://join/<key>`.

## Limits

- **IP addresses.** Hyperswarm connects peers directly. Citizens who must stay hidden need Testigo's Tor transport, which isn't wired in here yet.
- **Editors can censor membership.** They can't forge posts or unmask anyone, but they decide who joins. Several blogs with different editors is the answer, not one blog.
- **Collusion.** Three vetted members can confirm a false post. Reputation slows this down, it doesn't stop it.
- **The day comes from editors.** If they stop ticking it, burner posting stops after two days. Pseudonyms keep working.
- **Member list size.** The whole list is one Hyperbee value, fine for hundreds of members, not for tens of thousands.
