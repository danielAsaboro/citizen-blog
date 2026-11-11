// Reaching a seeder over HyperDHT to hand it a post (lib/submit.js).
//
// A one-off DHT node and a fresh key pair per post: no topic is announced or
// looked up, and nothing ties the dial to this device's reader connections.
// The seeder still sees the device's address. That is acceptable for someone
// who only needs their name kept off the post, and not for a source at risk:
// they need the Tor transport, which replaces this file and nothing else.
// Kept apart from submit.js so a build for them can leave HyperDHT out.

import DHT from 'hyperdht'

export function dialSeeder(getBlog, { bootstrap } = {}) {
  return async function connect() {
    const seeders = await getBlog().seeders()
    if (!seeders.length) throw new Error('this blog has no seeder to hand posts to yet')
    const key = seeders[Math.floor(Math.random() * seeders.length)]
    const dht = new DHT(bootstrap ? { bootstrap } : {})
    const socket = dht.connect(key, { keyPair: DHT.keyPair() })
    socket.once('close', () => dht.destroy().catch(() => {}))
    await new Promise((resolve, reject) => {
      socket.once('open', resolve)
      socket.once('error', () => reject(new Error('couldn’t reach a seeder')))
    })
    return socket
  }
}
