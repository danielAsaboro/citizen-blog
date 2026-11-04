import { router } from 'expo-router'
import { StyleSheet, Text, View } from 'react-native'
import type { SFSymbol } from 'expo-symbols'
import { Step } from '../../src/onboarding'
import { radius, space, type, useColors } from '../../src/theme'
import { Button, Icon } from '../../src/ui'

const POINTS: { icon: SFSymbol; title: string; body: string }[] = [
  {
    icon: 'person.crop.circle.badge.xmark',
    title: 'No account, no phone number',
    body: 'There is nothing to sign up for and nothing that ties you to a name.'
  },
  {
    icon: 'checkmark.seal',
    title: 'Proof without a name',
    body: 'Each post carries a proof that a vetted member wrote it. It never says which member.'
  },
  {
    icon: 'square.on.square',
    title: 'Every reader keeps a copy',
    body: 'Posts live on the devices of the people who read them. There is no server to raid or switch off.'
  }
]

export default function Safety() {
  const c = useColors()
  return (
    <Step step={1} title='How you stay hidden' actions={<Button label='Continue' onPress={() => router.push('/onboarding/identity')} />}>
      <View style={{ gap: space.xl, marginTop: space.sm }}>
        {POINTS.map((p) => (
          <View key={p.title} style={st.point}>
            <View style={[st.icon, { backgroundColor: c.raised }]}>
              <Icon name={p.icon} size={20} color={c.text} />
            </View>
            <View style={{ flex: 1, gap: space.xs }}>
              <Text style={[type.label, { color: c.text, fontSize: 17 }]}>{p.title}</Text>
              <Text style={[type.callout, { color: c.secondary }]}>{p.body}</Text>
            </View>
          </View>
        ))}
      </View>
      <View style={[st.caveat, { backgroundColor: c.raised }]}>
        <Icon name='exclamationmark.triangle' size={16} color={c.secondary} />
        <Text style={[type.caption, { color: c.secondary, flex: 1 }]}>
          People you connect to can see your internet address. For anything that could put you at risk, connect through Tor or a trusted VPN first.
        </Text>
      </View>
    </Step>
  )
}

const st = StyleSheet.create({
  point: { flexDirection: 'row', gap: space.lg, alignItems: 'flex-start' },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  caveat: { flexDirection: 'row', gap: space.md, padding: space.lg, borderRadius: radius.control, marginTop: space.sm, alignItems: 'flex-start' }
})
