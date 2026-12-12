# Citizen Blog

[![ci](https://github.com/danielAsaboro/citizen-blog/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/danielAsaboro/citizen-blog/actions/workflows/ci.yml?query=branch%3Amain)

Citizens report how politicians handle public money. Reports are anonymous or pseudonymous, other citizens confirm or dispute them, and a pseudonym that keeps being right earns reputation. No server: every reader holds a copy, so a post survives its author going quiet.

Research prototype. Unaudited. Not safe yet for anyone a state or a cartel is looking for (see [Limits](#limits)).

## What this demonstrates

**The problem.** In Nigeria the evidence of how public money is spent sits in budget PDFs and contract notices, and the people who line them up against what was built can lose their jobs or worse. Citizen Blog lets vetted citizens post claims with their source documents, anonymously or under a pseudonym that earns reputation when others confirm it. Every reader holds a copy, so a post outlives its author going quiet. The names, politicians and figures in `.demo/` and the tests are made up.

**How it uses the stack.**

- **Autobase** with optimistic writes: citizens are never added as writers, and `apply()` acks a block only after checking its Semaphore proof.
- **Hyperbee** is the view: posts, votes, reputation, politician totals and the member tree. The extension is on for cold reads.
- **Hyperdrive** holds each author's evidence; a claim cites a file by hash, and seeders mirror every cited file.
- **Corestore** namespaces keep the pseudonym, each burner and each burner's drive apart so nothing links them.
- **Hyperswarm and HyperDHT** find peers on the blog's topic, and readers dial the editors' seeders directly with `joinPeer`.

**Runs on** macOS and Linux as a CLI (Node), and on iPad as an Expo app that proves natively and checks every proof in a Bare worklet.

**App state** is four small Zustand stores (`mobile/src/store`): session, feed, proving and preview. Screens read named hooks; actions are events that reach the worklet through the services passed to `connect()`, posts are kept as `{ ids, byId }` newest first, and a proof run only updates its card while it still owns it. 36 store tests run in Node, and 14 screen tests render the real app on a fake worklet that can delay, refuse or crash (`npm run test:mobile`).

**Tests.** 28 tests, 136 asserts, all passing. The anonymous authorship code comes from Testigo (`../testigo/packages/authorship`), so clone [testigo](https://github.com/danielAsaboro/testigo) next to this folder first.

```bash
npm install
npm test
```

**Lessons applied** from my Holepunch video scripts:

- [`f5b30ec`](https://github.com/danielAsaboro/citizen-blog/commit/f5b30ec1bebed21aa6d0d48fb045dce3dc6c965f) Open the view with the Hyperbee extension on (Hyperbee script, 44:45)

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

The anonymous authorship code is shared with Testigo: this package depends on `../testigo/packages/authorship` rather than copying it. The pseudonym mode in `lib/writer.js` is the part to move into that package once both projects settle on it.

## The Holepunch stack, piece by piece

| Module | What it does here | Where |
| --- | --- | --- |
| Autobase | One multi-writer log. Editors are real writers; citizens append `optimistic` blocks that `apply` acks only after checking their Semaphore proof | `lib/blog.js`, `lib/view.js` |
| Hyperbee | The view every peer builds from the log: posts, votes, reputation, totals, members, roots, seeders, all key-ranged for feed and per-politician reads | `lib/view.js`, `lib/blog.js` |
| Hypercore | Under all of it: each writer core, the view, and each evidence drive's metadata and blob cores. Evidence is fetched sparsely, block by block | `lib/evidence.js` |
| Hyperdrive | Each author's documents (contract PDFs, budget scans). A claim cites `{ sha256, drive, path }`; readers fetch one file on demand and check the hash; seeders mirror every cited file with `drive.get` so documents outlive their author | `lib/evidence.js`, `bin/citizen-blog.js` |
| Corestore | One store per device; namespaces keep the pseudonym, each burner and each burner's drive apart so nothing links them, and one replication stream carries them all | `lib/writer.js`, `mobile/peer.mjs` |
| Hyperswarm | Peers find each other on the blog's discovery key. Editors and seeders use a stable key from `corestore.createKeyPair()`; members get a fresh one each run | `bin/citizen-blog.js`, `mobile/peer.mjs` |
| HyperDHT | Editors publish their swarm keys in the view (`meta/seeders`); readers `swarm.joinPeer()` them, a direct DHT dial that holepunches through NAT without waiting on the topic lookup | `lib/view.js`, `mobile/peer.mjs`, `test/stack.test.js` |
| Protomux (wakeup) | Carries wakeup hints on the same stream, so peers learn about citizens' writer cores even though citizens are never added as writers | `lib/writer.js` |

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
| `lib/evidence.js` | Evidence documents in Hyperdrive: attach, sparse fetch with SHA-256 check, seeder mirroring |
| `lib/semaphore-inputs.js` | Semaphore circuit inputs and proof packing for native provers |
| `lib/writer.js` | `Writer`: a member's pseudonym and burner posts, with the prover passed in |
| `lib/citizen.js` | `Citizen`: a `Writer` that proves with snarkjs in Node |
| `lib/view.js` | `apply`: editor ops, proof checks, votes, totals |
| `lib/verify.js` | Every proof check, scopes and messages, with no snarkjs |
| `lib/groth16.js` | Semaphore's Groth16 check on `@noble/curves`, pure JavaScript |
| `mobile/` | iPad and iPhone app: a Bare worklet runs `CitizenBlog`, React Native draws it |
| `lib/reputation.js` | Vote weight and status thresholds, pure functions |
| `lib/report.js` | Report and vote validation, canonical hashing, claim totals |
| `bin/citizen-blog.js` | CLI over Hyperswarm |

## On iPad

`mobile/` is an Expo app with the peer in a Bare worklet (`mobile/peer.mjs`). It makes the member key on the device, joins a blog from a key or a `citizenblog://join/<key>` link, checks every proof itself, seeds the blog, and posts and votes under the member's pseudonym or anonymously.

iOS runs Bare's V8 without a JIT, which turns WebAssembly off, and snarkjs needs WebAssembly to prove. So the worklet builds the circuit inputs (`lib/semaphore-inputs.js`) and asks the app for each proof. The app proves natively with iden3's [circom-witnesscalc](https://github.com/iden3/circom-witnesscalc) and [rapidsnark](https://github.com/iden3/rapidsnark), about 0.3 s per proof in the simulator. If that fails it falls back to a hidden WebView (`mobile/prover/`), where WebKit keeps WebAssembly on, at about 7 s. Neither path touches the network, and the circuit ships inside the app. Checking proofs stays in the worklet with `lib/groth16.js`.

The native witness needs a graph of the circuit, `mobile/assets/semaphore/semaphore-16.wcd`. It is checked in; `mobile/scripts/build-witness-graph.sh` rebuilds it, pinned to the witnesscalc version the iOS pod expects.

```bash
cd mobile && npm install && node scripts/build-prover.mjs && npm run prebuild
```

### Try it with the Mac

```bash
mkfifo .demo/editor.in
tail -f .demo/editor.in | npx citizen-blog editor --dir .demo/editor   # prints the blog key
echo "name Lagos Public Money" > .demo/editor.in
echo "day" > .demo/editor.in
```

Open `citizenblog://join/<blog key>` on the iPad, create the member key, then add its commitment (shown under the QR code) with `echo "add <commitment>" > .demo/editor.in`. The app switches to member as soon as the editor's block arrives.

## Limits

- **IP addresses.** Hyperswarm connects peers directly. Citizens who must stay hidden need Testigo's Tor transport, which isn't wired in here yet.
- **Editors can censor membership.** They can't forge posts or unmask anyone, but they decide who joins. Several blogs with different editors is the answer, not one blog.
- **Collusion.** Three vetted members can confirm a false post. Reputation slows this down, it doesn't stop it.
- **The day comes from editors.** If they stop ticking it, burner posting stops after two days. Pseudonyms keep working.
- **Member list size.** The whole list is one Hyperbee value, fine for hundreds of members, not for tens of thousands.
