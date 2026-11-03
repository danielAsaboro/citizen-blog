import { useEffect, useRef, useState } from 'react'
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import * as Clipboard from 'expo-clipboard'
import * as Linking from 'expo-linking'
import { Paths } from 'expo-file-system'
import { Worklet } from 'react-native-bare-kit'
import b4a from 'b4a'
import bundle from '../bundle/worklet.bundle.mjs'

type Claim = { kind: string; amount: number; currency: string; source: { url?: string; sha256?: string } }
type Post = {
  id: string
  mode: 'pseudonym' | 'burner'
  author: string | null
  score: number
  status: 'open' | 'confirmed' | 'disputed'
  votes: number
  body: { politician: { slug: string; name: string }; title: string; text?: string; claims: Claim[] }
}
type Politician = {
  slug: string
  name: string
  posts: number
  reported: Record<string, Record<string, number>>
  confirmed: Record<string, Record<string, number>>
}
type State = {
  member: boolean
  members: number
  day: string | null
  peers: number
  feed: Post[]
  politicians: Politician[]
}

// One worklet per app run. Messages are JSON, one per line, matching worklet.mjs.
function usePeer() {
  const worklet = useRef<Worklet | null>(null)
  const calls = useRef(new Map<number, (msg: any) => void>())
  const nextId = useRef(0)
  const [commitment, setCommitment] = useState<string | null>(null)
  const [blogKey, setBlogKey] = useState<string | null>(null)
  const [state, setState] = useState<State | null>(null)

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
        if (msg.event === 'identity') setCommitment(msg.commitment)
        else if (msg.event === 'joined') setBlogKey(msg.key)
        else if (msg.event === 'state') setState(msg.state)
        else calls.current.get(msg.id)?.(msg)
      }
    })
    worklet.current = w
    return () => w.terminate()
  }, [])

  function call(cmd: string, args: object = {}) {
    const id = ++nextId.current
    return new Promise<any>((resolve, reject) => {
      calls.current.set(id, (msg) => {
        calls.current.delete(id)
        msg.ok ? resolve(msg.result) : reject(new Error(msg.error))
      })
      worklet.current!.IPC.write(b4a.from(JSON.stringify({ id, cmd, args }) + '\n'))
    })
  }

  return { call, commitment, blogKey, state }
}

type Call = (cmd: string, args?: object) => Promise<any>

export default function App() {
  const c = useColorScheme() === 'dark' ? darkColors : lightColors
  const peer = usePeer()
  const [joinKey, setJoinKey] = useState('')
  const url = Linking.useURL()

  // citizenblog://join/<key> opens straight into a blog.
  useEffect(() => {
    const key = url?.match(/join\/([0-9a-f]{64})/)?.[1]
    if (key && peer.commitment && !peer.blogKey) peer.call('join', { key })
  }, [url, peer.commitment])

  if (!peer.commitment) {
    return (
      <SafeAreaView style={[s.screen, s.center, { backgroundColor: c.bg }]}>
        <Text style={{ color: c.muted }}>Starting peer…</Text>
      </SafeAreaView>
    )
  }

  if (!peer.blogKey) {
    return (
      <SafeAreaView style={[s.screen, { backgroundColor: c.bg }]}>
        <View style={s.join}>
          <Text style={[s.title, { color: c.text }]}>Citizen Blog</Text>
          <TextInput
            style={[s.input, { color: c.text, borderColor: c.line }]}
            placeholder='Blog key'
            placeholderTextColor={c.muted}
            autoCapitalize='none'
            autoCorrect={false}
            value={joinKey}
            onChangeText={setJoinKey}
          />
          <Row>
            <Button
              c={c}
              label='Paste'
              onPress={async () => setJoinKey((await Clipboard.getStringAsync()).trim())}
            />
            <Button
              c={c}
              primary
              label='Join'
              disabled={!/^[0-9a-f]{64}$/.test(joinKey.trim())}
              onPress={() => peer.call('join', { key: joinKey.trim() })}
            />
          </Row>
        </View>
      </SafeAreaView>
    )
  }

  const st = peer.state

  return (
    <SafeAreaView style={[s.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={s.scroll}>
        <View style={s.header}>
          <Text style={[s.title, { color: c.text }]}>Citizen Blog</Text>
          <Text style={[s.meta, { color: c.muted }]}>
            {st ? `${st.peers} peers · ${st.members} members` : 'Connecting…'}
            {st?.day ? ` · ${st.day}` : ''}
          </Text>
        </View>

        {st && !st.member && (
          <Section c={c} title='Ask an editor to add you'>
            <KeyRow c={c} label='Commitment' value={peer.commitment} />
          </Section>
        )}

        {!!st?.politicians.length && (
          <Section c={c} title='Politicians'>
            {st.politicians.map((p) => (
              <View key={p.slug} style={s.polRow}>
                <Text style={[s.polName, { color: c.text }]}>{p.name}</Text>
                <Text style={[s.meta, { color: c.muted }]}>
                  Reported {money(p.reported)} · Confirmed {money(p.confirmed)}
                </Text>
              </View>
            ))}
          </Section>
        )}

        {st?.member && <ReportForm c={c} call={peer.call} />}

        <Section c={c} title='Reports'>
          {st?.feed.length ? (
            st.feed.map((p) => <PostCard key={p.id} c={c} post={p} call={peer.call} canVote={!!st.member} />)
          ) : (
            <Text style={{ color: c.muted }}>No reports yet</Text>
          )}
        </Section>

        <KeyRow c={c} label='Blog' value={peer.blogKey} />
      </ScrollView>
    </SafeAreaView>
  )
}

function PostCard({ c, post, call, canVote }: { c: Colors; post: Post; call: Call; canVote: boolean }) {
  const [busy, setBusy] = useState<string | null>(null)

  async function vote(stance: 'confirm' | 'dispute') {
    setBusy(stance)
    try {
      await call('vote', { post: post.id, stance })
    } catch (err: any) {
      Alert.alert('Vote not sent', err.message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <View style={[s.post, { borderColor: c.line }]}>
      <View style={s.spread}>
        <Text style={[s.postTitle, { color: c.text }]}>{post.body.title}</Text>
        <Text style={{ color: c[post.status], fontWeight: '600' }}>
          {post.status} {post.score > 0 ? '+' : ''}
          {post.score}
        </Text>
      </View>
      <Text style={[s.meta, { color: c.muted }]}>
        {post.body.politician.name} · {post.author ? `pseudonym ${post.author.slice(0, 8)}` : 'anonymous'}
      </Text>
      {post.body.claims.map((cl, i) => (
        <Text key={i} style={[s.mono, { color: c.text }]}>
          {cl.kind} {(cl.amount / 100).toLocaleString()} {cl.currency}
        </Text>
      ))}
      {canVote && (
        <Row>
          <Button c={c} label={busy === 'confirm' ? 'Proving…' : 'Confirm'} disabled={!!busy} onPress={() => vote('confirm')} />
          <Button c={c} label={busy === 'dispute' ? 'Proving…' : 'Dispute'} disabled={!!busy} onPress={() => vote('dispute')} />
        </Row>
      )}
    </View>
  )
}

function ReportForm({ c, call }: { c: Colors; call: Call }) {
  const [politician, setPolitician] = useState('')
  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState('')
  const [kind, setKind] = useState('contract')
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)

  async function send() {
    setBusy(true)
    try {
      await call('report', { politician, title, kind, amount, currency: 'NGN', url })
      setTitle('')
      setAmount('')
      setUrl('')
    } catch (err: any) {
      Alert.alert('Report not sent', err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section c={c} title='New report'>
      <Field c={c} placeholder='Politician' value={politician} onChangeText={setPolitician} autoCapitalize='words' />
      <Field c={c} placeholder='What happened' value={title} onChangeText={setTitle} autoCapitalize='sentences' />
      <Row>
        {['contract', 'budget', 'asset', 'expense', 'donation'].map((k) => (
          <Button key={k} c={c} label={k} primary={kind === k} onPress={() => setKind(k)} />
        ))}
      </Row>
      <Field c={c} placeholder='Amount in naira' keyboardType='decimal-pad' value={amount} onChangeText={setAmount} />
      <Field c={c} placeholder='Source link (https://…)' keyboardType='url' value={url} onChangeText={setUrl} />
      <Button
        c={c}
        primary
        label={busy ? 'Proving membership…' : 'Post under my pseudonym'}
        disabled={busy || !politician || !title || !amount || !url.startsWith('https://')}
        onPress={send}
      />
    </Section>
  )
}

function money(totals: Politician['reported']) {
  const parts = Object.entries(totals).map(
    ([currency, byKind]) =>
      `${(Object.values(byKind).reduce((a, b) => a + b, 0) / 100).toLocaleString()} ${currency}`
  )
  return parts.length ? parts.join(', ') : '0'
}

function KeyRow({ c, label, value }: { c: Colors; label: string; value: string }) {
  return (
    <Pressable
      style={[s.keyRow, { borderColor: c.line }]}
      onPress={async () => {
        await Clipboard.setStringAsync(value)
        Alert.alert('Copied', `${label} copied`)
      }}
    >
      <Text style={[s.keyLabel, { color: c.muted }]}>{label}</Text>
      <Text style={[s.mono, { color: c.text, flex: 1 }]} numberOfLines={1} ellipsizeMode='middle'>
        {value}
      </Text>
      <Text style={{ color: c.accent }}>Copy</Text>
    </Pressable>
  )
}

function Section({ c, title, children }: { c: Colors; title: string; children: React.ReactNode }) {
  return (
    <View style={[s.section, { backgroundColor: c.card }]}>
      <Text style={[s.sectionTitle, { color: c.text }]}>{title}</Text>
      {children}
    </View>
  )
}

function Field({ c, ...props }: { c: Colors } & React.ComponentProps<typeof TextInput>) {
  return (
    <TextInput
      style={[s.input, { color: c.text, borderColor: c.line }]}
      placeholderTextColor={c.muted}
      autoCapitalize='none'
      autoCorrect={false}
      {...props}
    />
  )
}

function Row({ children }: { children: React.ReactNode }) {
  return <View style={s.row}>{children}</View>
}

function Button({
  c,
  label,
  onPress,
  primary,
  disabled
}: {
  c: Colors
  label: string
  onPress: () => void
  primary?: boolean
  disabled?: boolean
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        s.button,
        primary ? { backgroundColor: c.accent } : { borderColor: c.line, borderWidth: 1 },
        disabled && { opacity: 0.4 }
      ]}
    >
      <Text style={{ color: primary ? c.onAccent : c.text, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  )
}

const lightColors = {
  bg: '#f6f5f2',
  card: '#ffffff',
  text: '#1b1b1a',
  muted: '#6f6d68',
  line: '#dcd9d2',
  accent: '#7a3b12',
  onAccent: '#ffffff',
  confirmed: '#1f6f50',
  disputed: '#b4442c',
  open: '#8a6d1f'
}
const darkColors: typeof lightColors = {
  bg: '#121211',
  card: '#1c1c1a',
  text: '#ecebe7',
  muted: '#9b9993',
  line: '#33322f',
  accent: '#e09a5f',
  onAccent: '#24140a',
  confirmed: '#4fb88a',
  disputed: '#e07a62',
  open: '#d6b25a'
}
type Colors = typeof lightColors

const s = StyleSheet.create({
  screen: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  scroll: { padding: 24, gap: 16, maxWidth: 760, width: '100%', alignSelf: 'center' },
  join: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    gap: 16,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center'
  },
  header: { gap: 4 },
  title: { fontSize: 28, fontWeight: '700' },
  meta: { fontSize: 14 },
  section: { borderRadius: 12, padding: 16, gap: 10 },
  sectionTitle: { fontSize: 17, fontWeight: '600' },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center', flexWrap: 'wrap' },
  spread: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  button: { paddingHorizontal: 16, paddingVertical: 11, borderRadius: 8 },
  keyRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 8, padding: 12 },
  keyLabel: { width: 96 },
  mono: { fontFamily: 'Menlo', fontSize: 14 },
  polRow: { gap: 2 },
  polName: { fontSize: 17, fontWeight: '600' },
  post: { borderTopWidth: 1, paddingTop: 12, gap: 6 },
  postTitle: { fontSize: 16, fontWeight: '600', flex: 1 }
})
