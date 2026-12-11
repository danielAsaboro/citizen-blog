// The member key as a QR code, for an editor to scan in person.
import { StyleSheet, Text, View } from 'react-native'
import QRCode from 'react-native-qrcode-svg'
import { selectCommitment, useAppSelector } from './store'
import { radius, space, type, useColors } from './theme'

export function MemberCode({ size = 220 }: { size?: number }) {
  const c = useColors()
  const memberCode = useAppSelector(selectCommitment) ?? ''
  return (
    <View style={[m.code, { backgroundColor: c.paper, borderColor: c.line }]}>
      <QRCode value={memberCode} size={size} color={c.text} backgroundColor={c.paper} />
      <Text style={[type.figure, { color: c.muted, textAlign: 'center' }]} numberOfLines={2}>
        {memberCode.slice(0, 8)} … {memberCode.slice(-8)}
      </Text>
    </View>
  )
}

const m = StyleSheet.create({
  code: { alignSelf: 'center', alignItems: 'center', gap: space.lg, padding: space.xxl, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, marginTop: space.sm }
})
