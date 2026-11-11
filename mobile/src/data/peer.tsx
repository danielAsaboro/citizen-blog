// The bridge to the peer. Starts the Bare worklet (peer.mjs), speaks its
// line-per-message JSON, and makes the Semaphore proofs the worklet can't
// (iOS turns WebAssembly off there): natively with iden3's witnesscalc and
// rapidsnark, or in a hidden WebView if the native prover fails.
import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import { WebView, type WebViewMessageEvent } from 'react-native-webview'
import { Asset } from 'expo-asset'
import { File, Paths } from 'expo-file-system'
import { Worklet } from 'react-native-bare-kit'
import { calculateWitness } from '@iden3/react-native-circom-witnesscalc'
import { groth16Prove } from '@iden3/react-native-rapidsnark'
import b4a from 'b4a'
import bundle from '../../bundle/worklet.bundle.mjs'
import proverPage from '../../bundle/prover.bundle.js'

// What peer.mjs sends as `state`. See readState() there.
export type PeerPost = {
  id: string
  seq: number
  mode: 'pseudonym' | 'burner'
  author: string | null
  score: number
  status: 'open' | 'confirmed' | 'disputed'
  votes: number
  at?: string | null
  body: {
    politician: { slug: string; name: string; office?: string }
    title: string
    text?: string
    postedAt?: string
    claims: { kind: string; amount: number; currency: string; date: string; source: { url?: string; sha256?: string; drive?: string; path?: string; label?: string } }[]
  }
  voteList: { pseudonym: string; stance: 'confirm' | 'dispute'; weight: number; note: string; at: string | null }[]
}

// One update from the worklet: the header in full, posts and politicians as
// a full set or as just the ones that changed.
type PeerMessage = Omit<PeerState, 'feed' | 'politicians'> & {
  changes: { full: boolean; version: number; posts: PeerPost[]; politicians: PeerState['politicians'] }
}

export type PeerState = {
  key: string
  name: string | null
  members: number
  day: string | null
  peers: number
  synced: string
  membership: 'none' | 'pending' | 'member' | 'removed'
  pseudonym: string | null
  reputation: { pseudonym: string; score: number; posts: number; votes: number } | null
  burnerSlotsLeft: number
  feed: PeerPost[]
  politicians: { slug: string; name: string; posts: number; reported: Record<string, Record<string, number>>; confirmed: Record<string, Record<string, number>> }[]
}

export type Peer<R = PeerPost> = {
  ready: boolean
  state: PeerState | null
  // The feed, newest first, each post converted once when it changes.
  reports: R[]
  error: string | null
  call<T = any>(cmd: string, args?: object): Promise<T>
  prover: React.ReactNode
}

export function usePeer<R>(convert: (post: PeerPost) => R): Peer<R> {
  const worklet = useRef<Worklet | null>(null)
  const calls = useRef(new Map<number, (msg: any) => void>())
  const nextId = useRef(0)
  const web = useRef<WebView | null>(null)
  const proverLoaded = useRef<Promise<void> | null>(null)
  const proverReady = useRef<() => void>(() => {})
  const [ready, setReady] = useState(false)
  const [state, setState] = useState<PeerState | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Posts by their feed sequence number, which the view keeps dense from 0:
  // a flat array, so merging a changed post is an index write, not a lookup.
  const posts = useRef<PeerPost[]>([])
  const converted = useRef<R[]>([])
  const [reports, setReports] = useState<R[]>([])
  const politicians = useRef<PeerState['politicians']>([])

  function merge({ changes, ...head }: PeerMessage): PeerState {
    if (changes.full) {
      posts.current = []
      converted.current = []
      politicians.current = []
    }
    for (const p of changes.posts) {
      posts.current[p.seq] = p
      converted.current[p.seq] = convert(p)
    }
    for (const p of changes.politicians) {
      const i = politicians.current.findIndex((q) => q.slug === p.slug)
      if (i === -1) politicians.current.push(p)
      else politicians.current[i] = p
    }
    const feed: PeerPost[] = []
    const out: R[] = []
    for (let i = posts.current.length - 1; i >= 0; i--) {
      if (!posts.current[i]) continue
      feed.push(posts.current[i])
      out.push(converted.current[i])
    }
    setReports(out)
    return { ...head, feed, politicians: politicians.current.slice() }
  }

  function write(msg: object) {
    worklet.current?.IPC.write(b4a.from(JSON.stringify(msg) + '\n'))
  }

  function call(cmd: string, args: object = {}) {
    const id = ++nextId.current
    return new Promise<any>((resolve, reject) => {
      calls.current.set(id, (msg) => {
        calls.current.delete(id)
        msg.ok ? resolve(msg.result) : reject(new Error(msg.error))
      })
      write({ id, cmd, args })
    })
  }

  // The circuit is about 5 MB, so it goes to the page once, on the first proof.
  function loadProver() {
    if (!proverLoaded.current) {
      proverLoaded.current = (async () => {
        const [wasm, zkey] = await Asset.loadAsync([
          require('../../assets/semaphore/semaphore-16.wasm'),
          require('../../assets/semaphore/semaphore-16.zkey')
        ])
        const read = (a: Asset) => new File(a.localUri!).base64()
        const msg = { cmd: 'load', wasm: await read(wasm), zkey: await read(zkey) }
        await new Promise<void>((resolve) => {
          proverReady.current = resolve
          web.current?.injectJavaScript(`window.handle(${JSON.stringify(msg)});true;`)
        })
      })().catch((err) => {
        proverLoaded.current = null
        throw err
      })
    }
    return proverLoaded.current
  }

  // The witness graph and the zkey stay on disk; rapidsnark reads the zkey by path.
  const native = useRef<Promise<{ graph: string; zkey: string }> | null>(null)
  function loadNative() {
    if (!native.current) {
      native.current = (async () => {
        const [graph, zkey] = await Asset.loadAsync([
          require('../../assets/semaphore/semaphore-16.wcd'),
          require('../../assets/semaphore/semaphore-16.zkey')
        ])
        return { graph: await new File(graph.localUri!).base64(), zkey: decodeURIComponent(zkey.localUri!.replace(/^file:\/\//, '')) }
      })().catch((err) => {
        native.current = null
        throw err
      })
    }
    return native.current
  }

  async function prove(id: number, request: { inputs: string }) {
    const reply = (args: object) => write({ id: ++nextId.current, cmd: 'proved', args: { id, ...args } })
    try {
      const t0 = Date.now()
      const { graph, zkey } = await loadNative()
      const witness = await calculateWitness(request.inputs, graph)
      const { proof, pub_signals } = await groth16Prove(zkey, witness)
      console.log(`native proof in ${Date.now() - t0} ms`)
      return reply({ ok: true, proof: { raw: { proof: JSON.parse(proof), publicSignals: JSON.parse(pub_signals) } } })
    } catch (err: any) {
      console.warn('native prover failed, using the WebView:', err?.message)
    }
    try {
      await loadProver()
      web.current?.injectJavaScript(`window.handle(${JSON.stringify({ cmd: 'prove', id, ...request })});true;`)
    } catch (err: any) {
      reply({ ok: false, error: err.message })
    }
  }

  function onProverMessage(e: WebViewMessageEvent) {
    const msg = JSON.parse(e.nativeEvent.data)
    if (msg.event === 'loaded') return proverReady.current()
    if (msg.event === 'ready') return
    write({ id: ++nextId.current, cmd: 'proved', args: msg })
  }

  useEffect(() => {
    const w = new Worklet()
    w.start('/worklet.bundle', bundle, [Paths.document.uri])
    let buffered = ''
    w.IPC.on('data', (data: unknown) => {
      buffered += b4a.toString(data as Uint8Array)
      let nl
      while ((nl = buffered.indexOf('\n')) !== -1) {
        const msg = JSON.parse(buffered.slice(0, nl))
        buffered = buffered.slice(nl + 1)
        if (msg.event === 'ready') setReady(true)
        else if (msg.event === 'state') setState(msg.state && merge(msg.state))
        else if (msg.event === 'error') setError(msg.error)
        else if (msg.event === 'prove') prove(msg.id, msg.request)
        else calls.current.get(msg.id)?.(msg)
      }
    })
    worklet.current = w
    return () => w.terminate()
  }, [])

  // Hidden, no network: the page only ever hears from this app.
  const prover = (
    <View style={{ width: 0, height: 0, position: 'absolute' }} pointerEvents='none'>
      <WebView
        ref={web}
        source={{ html: proverPage }}
        originWhitelist={['about:blank']}
        onMessage={onProverMessage}
        javaScriptEnabled
        incognito
        style={{ width: 1, height: 1 }}
      />
    </View>
  )

  return { ready, state, reports, error, call, prover }
}
