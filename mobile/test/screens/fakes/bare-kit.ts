// react-native-bare-kit without the native Bare thread. src/data/peer.tsx and
// the stores run unchanged against it; only the worklet's side of the IPC line
// protocol (peer.mjs) is played here: `ready` on start, a reply to each request
// by its `cmd`, and `state` whenever the blog changes. Tests change the blog
// (worklet.push), answer a request by hand (worklet.hold), refuse it
// (worklet.fail) or stop the worklet (worklet.crash).

import { jest } from '@jest/globals'
import b4a from 'b4a'
import type { PeerMessage } from '../../../src/store'
import { COMMITMENT, blog } from '../fixtures'

type Request = { id: number; cmd: string; args: any }
type Listener = (data?: unknown) => void

// What peer.mjs answers when a test has said nothing else
const answers: Record<string, (args: any) => unknown> = {
  start: () => ({
    commitment: worklet.commitment,
    blog: worklet.joined ? (worklet.state?.key ?? null) : null
  }),
  createIdentity: () => ({ commitment: (worklet.commitment ??= COMMITMENT) }),
  join: ({ key }) => {
    worklet.joined = true
    worklet.state ??= blog({ key })
    worklet.after(() => worklet.current?.sendState())
    return { key }
  },
  leave: () => {
    worklet.joined = false
    worklet.after(() => worklet.current?.send({ event: 'state', state: null }))
    return null
  },
  refresh: () => {
    worklet.after(() => worklet.current?.sendState())
    return null
  },
  post: () => ({ id: 'post-new' }),
  vote: () => null,
  evidence: () => ({ found: false })
}

export class Worklet {
  private listeners = new Map<string, Set<Listener>>()

  IPC = {
    on: (event: string, fn: Listener) => {
      if (!this.listeners.has(event)) this.listeners.set(event, new Set())
      this.listeners.get(event)!.add(fn)
    },
    write: jest.fn((data: Uint8Array) => {
      for (const line of b4a.toString(data).split('\n').filter(Boolean))
        this.request(JSON.parse(line))
    })
  }

  start(_filename: string, _source: unknown, _args: string[]) {
    worklet.current = this
    worklet.starts++
    // peer.tsx attaches its IPC listeners just after start(), so speak a tick
    // later. A promise, not queueMicrotask: renderRouter turns on Jest's fake
    // timers, which hold queueMicrotask until they are advanced
    Promise.resolve().then(() => {
      if (worklet.current !== this) return
      this.send({ event: 'ready' })
      // A saved blog is reopened at launch, and its state follows
      if (worklet.joined) this.sendState()
    })
  }

  // Like the real one: terminating destroys the IPC stream, which closes
  terminate = jest.fn(() => this.emit('close'))

  sendState() {
    if (worklet.joined && worklet.state) this.send({ event: 'state', state: worklet.state })
  }

  send(msg: object) {
    this.emit('data', b4a.from(JSON.stringify(msg) + '\n'))
  }

  emit(event: string, data?: unknown) {
    for (const fn of this.listeners.get(event) ?? []) fn(data)
  }

  private request(req: Request) {
    worklet.requests.push(req)
    const held = worklet.held.get(req.cmd)
    if (held?.length) {
      held.shift()!(req)
      return
    }
    const failure = worklet.failures.get(req.cmd)
    Promise.resolve().then(() => {
      if (failure !== undefined) this.send({ id: req.id, ok: false, error: failure })
      else
        this.send({
          id: req.id,
          ok: true,
          result: (answers[req.cmd] ?? (() => null))(req.args) ?? null
        })
    })
  }
}

export const worklet = {
  // The blog the worklet holds, as its next `state` event; null before any
  state: null as PeerMessage | null,
  // A blog was joined on an earlier launch (peer.mjs keeps blog.txt)
  joined: false,
  // The member identity on this device, if one was made already
  commitment: null as string | null,
  current: null as Worklet | null,
  starts: 0,
  requests: [] as Request[],
  held: new Map<string, ((req: Request) => void)[]>(),
  failures: new Map<string, string>(),

  // A device that has never run the app
  reset() {
    worklet.state = null
    worklet.joined = false
    worklet.commitment = null
    worklet.current = null
    worklet.starts = 0
    worklet.requests = []
    worklet.held.clear()
    worklet.failures.clear()
  },

  // A device that made its key and joined this blog on an earlier launch
  returning(state: PeerMessage = blog()) {
    worklet.reset()
    worklet.state = state
    worklet.joined = true
    worklet.commitment = COMMITMENT
  },

  // The blog changed, as after a sync: the worklet sends what changed
  push(state: PeerMessage) {
    worklet.state = state
    worklet.current?.sendState()
  },

  // The next `cmd` request waits for the test: resolves with it, to reply by hand
  hold(cmd: string) {
    return new Promise<Request>((resolve) => {
      const queue = worklet.held.get(cmd) ?? []
      queue.push(resolve)
      worklet.held.set(cmd, queue)
    })
  },

  reply(req: Request, result: unknown) {
    worklet.current?.send({ id: req.id, ok: true, result })
  },

  refuse(req: Request, error: string) {
    worklet.current?.send({ id: req.id, ok: false, error })
  },

  // Every `cmd` request is refused with this error
  fail(cmd: string, error: string) {
    worklet.failures.set(cmd, error)
  },

  // The worklet exits on its own (a crash, or the OS ended it)
  crash() {
    const w = worklet.current
    worklet.current = null
    w?.emit('close')
  },

  // Runs after the reply in flight is on the wire, as peer.mjs sends state
  after(fn: () => void) {
    Promise.resolve().then(() => Promise.resolve().then(fn))
  },

  sent(cmd: string) {
    return worklet.requests.filter((r) => r.cmd === cmd).map((r) => r.args)
  }
}
