// Join a blog: enter a key, connect, then land as a reader waiting to be vetted.
import { useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { useLocalSearchParams } from 'expo-router'
import { finishOnboarding, joinBlog, joinErrorDismissed, selectBlog, selectJoinError, selectMembership, selectPeers, useAppDispatch, useAppSelector } from '../../src/store'
import { Step } from '../../src/onboarding'
import { radius, space, type, useColors } from '../../src/theme'
import { Button, Field, Icon, Mark } from '../../src/ui'

export default function Join() {
  const c = useColors()
  const dispatch = useAppDispatch()
  const blog = useAppSelector(selectBlog)
  const joinError = useAppSelector(selectJoinError)
  const peers = useAppSelector(selectPeers)
  const membership = useAppSelector(selectMembership)
  const params = useLocalSearchParams<{ key?: string }>()
  const [key, setKey] = useState(params.key ?? '')
  const [tried, setTried] = useState(false)
  // Opening a key works offline, so "joined" waits until the blog has arrived from a peer.
  const joined = tried && !joinError && !!blog && (peers > 0 || blog.members > 0)
  const connecting = tried && !joinError && !joined

  if (joined) {
    return (
      <Step
        step={3}
        title='You’re in'
        actions={<Button label='Start reading' onPress={() => dispatch(finishOnboarding())} />}
      >
        <View style={[j.blog, { backgroundColor: c.card, borderColor: c.line }]}>
          <Mark size={40} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[type.heading, { color: c.text }]}>{blog?.name}</Text>
            <Text style={[type.caption, { color: c.secondary }]}>
              {blog?.members} {blog?.members === 1 ? 'member' : 'members'} · {peers} {peers === 1 ? 'peer' : 'peers'} online
            </Text>
          </View>
        </View>
        {membership !== 'member' && (
          <View style={[j.pending, { backgroundColor: c.raised }]}>
            <Icon name='clock' size={16} color={c.secondary} />
            <Text style={[type.callout, { color: c.secondary, flex: 1 }]}>
              You can read everything now. You can post and vote once an editor adds your member key.
            </Text>
          </View>
        )}
      </Step>
    )
  }

  return (
    <Step
      step={3}
      title='Join a blog'
      body='Each blog is run by a few editors, like a newsroom or a residents’ association. They share its key as a link or a QR code.'
      actions={
        <Button
          label={connecting ? 'Connecting' : 'Join'}
          busy={connecting}
          disabled={key.trim().length === 0}
          onPress={() => {
            setTried(true)
            dispatch(joinBlog(key.trim().replace(/^citizenblog:\/\/join\//, '')))
          }}
        />
      }
    >
      <Field
        placeholder='Blog key or link'
        autoCapitalize='none'
        autoCorrect={false}
        value={key}
        onChangeText={(t) => {
          setKey(t)
          if (joinError) dispatch(joinErrorDismissed())
        }}
        error={tried ? joinError : null}
        style={{ fontFamily: 'Menlo', fontSize: 15 }}
      />
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button kind='secondary' icon='doc.on.clipboard' label='Paste' onPress={async () => setKey((await Clipboard.getStringAsync()).trim())} style={{ flex: 1 }} />
      </View>
      {connecting && (
        <View style={j.status}>
          <ActivityIndicator color={c.secondary} />
          <Text style={[type.callout, { color: c.secondary }]}>Looking for people who have this blog</Text>
        </View>
      )}
    </Step>
  )
}

const j = StyleSheet.create({
  blog: { flexDirection: 'row', alignItems: 'center', gap: space.lg, padding: space.xl, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth },
  pending: { flexDirection: 'row', gap: space.md, padding: space.lg, borderRadius: radius.control, alignItems: 'flex-start' },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.md }
})
