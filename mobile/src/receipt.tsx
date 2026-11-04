// The product's two moments: the report as a receipt with a stamp on it, and
// a politician's ledger bar. The stamp is the signature and appears only here.
import { useEffect, useRef } from 'react'
import { Animated, Easing, StyleSheet, Text, View, type ViewStyle } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import type { Claim, Report, Status } from './data/types'
import { kindLabel, longDate, naira, nairaShort } from './format'
import { font, radius, space, type, useColors } from './theme'

const STAMP_TEXT: Record<Status, string> = { open: 'Open', confirmed: 'Confirmed', disputed: 'Disputed' }

// An ink stamp, set a little askew. `landed` plays the press once, when a
// vote changes the status in front of you.
export function Stamp({ status, size = 'regular', landed }: { status: Status; size?: 'small' | 'regular' | 'large'; landed?: boolean }) {
  const c = useColors()
  const color = status === 'confirmed' ? c.confirmed : status === 'disputed' ? c.disputed : c.open
  const scale = useRef(new Animated.Value(landed ? 1.25 : 1)).current
  const opacity = useRef(new Animated.Value(landed ? 0 : 1)).current

  useEffect(() => {
    if (!landed) return
    Animated.parallel([
      Animated.timing(scale, { toValue: 1, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 120, useNativeDriver: true })
    ]).start()
  }, [landed, scale, opacity])

  const dims = size === 'large' ? { fontSize: 20, px: 14, py: 6, border: 2.5 } : size === 'small' ? { fontSize: 11, px: 6, py: 2, border: 1.5 } : { fontSize: 13, px: 8, py: 3, border: 2 }

  return (
    <Animated.View
      accessibilityLabel={`Status: ${STAMP_TEXT[status]}`}
      style={{
        alignSelf: 'flex-start',
        borderWidth: dims.border,
        borderColor: color,
        borderRadius: 4,
        paddingHorizontal: dims.px,
        paddingVertical: dims.py,
        opacity: opacity.interpolate({ inputRange: [0, 1], outputRange: [0, status === 'open' ? 0.75 : 0.9] }),
        transform: [{ rotate: status === 'open' ? '-2deg' : '-5deg' }, { scale }]
      }}
    >
      <Text style={{ color, fontSize: dims.fontSize, fontWeight: '700', letterSpacing: 1.2, fontFamily: font.mono }}>
        {STAMP_TEXT[status].toUpperCase()}
      </Text>
    </Animated.View>
  )
}

// The torn bottom edge of a receipt.
function Tear({ color, width }: { color: string; width: number }) {
  const teeth = Math.max(8, Math.round(width / 14))
  const step = width / teeth
  let d = `M0 0 H${width} V2`
  for (let i = teeth; i > 0; i--) {
    const x = i * step
    d += ` L${x - step / 2} 9 L${x - step} 2`
  }
  d += ' Z'
  return (
    <Svg width={width} height={10} style={{ marginTop: -1 }}>
      <Path d={d} fill={color} />
    </Svg>
  )
}

export function Receipt({ report, politicianName, width, style, landed, blank }: { report: Report; politicianName: string; width: number; style?: ViewStyle; landed?: boolean; blank?: boolean }) {
  const c = useColors()
  const total = report.claims.reduce((sum, cl) => sum + cl.amount, 0)
  if (blank) {
    // A receipt further down the pile: paper and its stamp, nothing to read.
    return (
      <View style={[{ width, shadowColor: c.shadow, shadowOpacity: 1, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } }, style]}>
        <View style={[r.paper, { backgroundColor: c.paper, height: 300, alignItems: 'flex-end' }]}>
          <Stamp status={report.status} size='large' />
        </View>
        <Tear color={c.paper} width={width} />
      </View>
    )
  }
  return (
    <View style={[{ width, shadowColor: c.shadow, shadowOpacity: 1, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } }, style]}>
      <View style={[r.paper, { backgroundColor: c.paper }]}>
        <View style={r.head}>
          <Text style={[type.caption, { color: c.muted, fontFamily: font.mono }]}>No. {String(report.seq).padStart(4, '0')}</Text>
          <Stamp status={report.status} size='large' landed={landed} />
        </View>
        <Text style={[type.caption, { color: c.secondary }]}>{politicianName}</Text>
        <Text style={[r.amount, { color: c.text }]}>{naira(total)}</Text>
        <View style={[r.rule, { borderColor: c.line }]} />
        {report.claims.map((cl, i) => (
          <ClaimLine key={i} claim={cl} />
        ))}
        <View style={[r.rule, { borderColor: c.line }]} />
        <View style={r.line}>
          <Text style={[type.caption, { color: c.muted }]}>Score</Text>
          <Text style={[type.figure, { color: c.text }]}>
            {report.score > 0 ? '+' : ''}
            {report.score} from {report.votes.length} {report.votes.length === 1 ? 'vote' : 'votes'}
          </Text>
        </View>
      </View>
      <Tear color={c.paper} width={width} />
    </View>
  )
}

function ClaimLine({ claim }: { claim: Claim }) {
  const c = useColors()
  return (
    <View style={{ gap: 2, paddingVertical: space.xs }}>
      <View style={r.line}>
        <Text style={[type.callout, { color: c.text }]}>{kindLabel[claim.kind]}</Text>
        <Text style={[type.figure, { color: c.text, fontSize: 15 }]}>{nairaShort(claim.amount)}</Text>
      </View>
      <View style={r.line}>
        <Text style={[type.caption, { color: c.muted, flex: 1 }]} numberOfLines={1}>
          {claim.source.label}
        </Text>
        <Text style={[type.caption, { color: c.muted }]}>{longDate(claim.date)}</Text>
      </View>
    </View>
  )
}

// What citizens reported against what has been confirmed, in one bar.
export function LedgerBar({ reported, confirmed, height = 10 }: { reported: number; confirmed: number; height?: number }) {
  const c = useColors()
  const share = reported > 0 ? confirmed / reported : 0
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ height, borderRadius: height / 2, backgroundColor: c.raised, overflow: 'hidden' }}>
        <View style={{ width: `${Math.round(share * 100)}%`, height, borderRadius: height / 2, backgroundColor: c.confirmed }} />
      </View>
    </View>
  )
}

const r = StyleSheet.create({
  paper: { borderTopLeftRadius: radius.control, borderTopRightRadius: radius.control, padding: space.xl, gap: space.sm },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space.xs },
  amount: { fontFamily: font.display, fontSize: 36, lineHeight: 42, fontVariant: ['tabular-nums'], letterSpacing: -0.5 },
  rule: { borderTopWidth: 1, borderStyle: 'dashed', marginVertical: space.xs },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space.md }
})
