// What the async actions reach outside the stores: the peer in the Bare
// worklet, a native confirm dialog and the clock. None of it is state. The
// peer bridge connects the real ones at launch; tests connect fakes.
export type PeerClient = { call<T = any>(cmd: string, args?: object): Promise<T> }

export type Services = {
  peer: PeerClient
  // Asked before an anonymous post from a very small group. True to post anyway.
  confirmSmallGroup(members: number): Promise<boolean>
  now(): number
}

let current: Services | null = null

export function connectServices(services: Services) {
  current = services
}

export function services(): Services {
  if (!current) throw new Error('store services are not connected')
  return current
}
