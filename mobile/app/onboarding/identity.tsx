// Create the member key on this device: not started, creating, ready.
import { router } from 'expo-router'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { MemberCode } from '../../src/member-code'
import { createIdentity, selectIdentity, useAppDispatch, useAppSelector } from '../../src/store'
import { Step } from '../../src/onboarding'
import { radius, space, type, useColors } from '../../src/theme'
import { Button, Icon } from '../../src/ui'

export default function Identity() {
  const c = useColors()
  const identity = useAppSelector(selectIdentity)
  const dispatch = useAppDispatch()

  if (identity === 'ready') {
    return (
      <Step
        step={2}
        title='Your member key'
        body='Show this to an editor in person. It lets them vet you without ever learning your name, and nothing on it links back to you.'
        actions={<Button label='Continue' onPress={() => router.push('/onboarding/join')} />}
      >
        <MemberCode />
        <View style={[id.note, { backgroundColor: c.raised }]}>
          <Icon name='lock' size={16} color={c.secondary} />
          <Text style={[type.caption, { color: c.secondary, flex: 1 }]}>The secret behind this key stays on this device. Delete the app and it is gone.</Text>
        </View>
      </Step>
    )
  }

  return (
    <Step
      step={2}
      title='Create your member key'
      body='Your key is what an editor adds to the blog. It proves you were vetted, and it is made on this device, so nobody else ever holds it.'
      actions={<Button label={identity === 'creating' ? 'Creating your key' : 'Create key'} busy={identity === 'creating'} onPress={() => dispatch(createIdentity())} />}
    >
      {/* The card the key will fill, so the next state lands in the same place. */}
      <View style={[id.slot, { borderColor: c.line, backgroundColor: c.card }]}>
        {identity === 'creating' ? (
          <>
            <ActivityIndicator color={c.secondary} />
            <Text style={[type.callout, { color: c.secondary, textAlign: 'center' }]}>Generating a secret only this device knows</Text>
          </>
        ) : (
          <>
            <Icon name='key' size={28} color={c.muted} />
            <Text style={[type.callout, { color: c.muted, textAlign: 'center' }]}>Your key will appear here</Text>
          </>
        )}
      </View>
    </Step>
  )
}

const id = StyleSheet.create({
  slot: { alignSelf: 'center', width: 268, height: 300, borderRadius: radius.card, borderWidth: 1.5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xxl, marginTop: space.sm },
  note: { flexDirection: 'row', gap: space.md, padding: space.lg, borderRadius: radius.control, alignItems: 'flex-start' }
})
