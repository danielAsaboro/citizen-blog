// The bridge to the peer. Starts the Bare worklet (peer.mjs), speaks its
// line-per-message JSON, and makes the Semaphore proofs the worklet can't
// (iOS turns WebAssembly off there): natively with iden3's witnesscalc and
// rapidsnark, or in a hidden WebView if the native prover fails.
import { useEffect, useRef } from 'react'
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
import { PEER_STOPPED } from '../store/convert'
import type { PeerMessage } from '../store/feed'

// What the worklet tells the app, as it happens. The peer bridge turns
// these into store actions; this file only speaks the wire protocol.
export type PeerEvents = {
  onReady(): void
  onState(state: PeerMessage | null): void
  onError(error: string): void
}

export type Peer = {
  call<T = any>(cmd: string, args?: object): Promise<T>
  prover: React.ReactNode
}

export function usePeer(events: PeerEvents): Peer {
  const worklet = useRef<Worklet | null>(null)
  const stopped = useRef(false)
  const calls = useRef(new Map<number, (msg: any) => void>())
  const nextId = useRef(0)
  const web = useRef<WebView | null>(null)
  const proverLoaded = useRef<Promise<void> | null>(null)
  const proverReady = useRef<() => void>(() => {})
  const on = useRef(events)
  on.current = events

  function write(msg: object) {
    worklet.current?.IPC.write(b4a.from(JSON.stringify(msg) + '\n'))
  }

  function call(cmd: string, args: object = {}) {
    if (stopped.current) return Promise.reject(new Error(PEER_STOPPED))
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
        if (msg.event === 'ready') on.current.onReady()
        else if (msg.event === 'state') on.current.onState(msg.state)
        else if (msg.event === 'error') on.current.onError(msg.error)
        else if (msg.event === 'prove') prove(msg.id, msg.request)
        else calls.current.get(msg.id)?.(msg)
      }
    })
    // The worklet exited: nothing in flight will be answered, so say so now
    w.IPC.on('error', () => {}) // close follows
    w.IPC.on('close', () => {
      if (worklet.current !== w) return
      stopped.current = true
      for (const settle of [...calls.current.values()]) settle({ ok: false, error: PEER_STOPPED })
    })
    worklet.current = w
    return () => {
      worklet.current = null
      w.terminate()
    }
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

  return { call, prover }
}
