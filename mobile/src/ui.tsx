// Small building blocks shared by every screen.
import { useEffect, useRef, type ReactNode } from 'react'
import { ActivityIndicator, Animated, Easing, Pressable, StyleSheet, Text, TextInput, View, type ViewStyle } from 'react-native'
import { SymbolView, type SFSymbol } from 'expo-symbols'
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect'
import * as Haptics from 'expo-haptics'
import Svg, { Circle, G, Path } from 'react-native-svg'
import { radius, space, type, useColors } from './theme'

export function Icon({ name, size = 17, color }: { name: SFSymbol; size?: number; color?: string }) {
  const c = useColors()
  return <SymbolView name={name} size={size} tintColor={color ?? c.secondary} weight='regular' />
}

// The brand mark: a receipt with a stamp on it.
export function Mark({ size = 40 }: { size?: number }) {
  const c = useColors()
  return (
    <Svg width={size} height={size} viewBox='0 0 64 64'>
      <Path
        d='M14 6h36v46l-4.5-3-4.5 3-4.5-3L32 52l-4.5-3-4.5 3-4.5-3L14 52V6z'
        fill={c.paper}
        stroke={c.text}
        strokeWidth={3}
        strokeLinejoin='round'
      />
      <Path d='M21 17h22M21 25h22M21 33h13' stroke={c.text} strokeWidth={3} strokeLinecap='round' />
      <G rotation={-12} origin='45, 44'>
        <Circle cx={45} cy={44} r={12} fill={c.accent} />
        <Path d='M40 44.5l3.5 3.5 6.5-7' fill='none' stroke={c.paper} strokeWidth={3} strokeLinecap='round' strokeLinejoin='round' />
      </G>
    </Svg>
  )
}

type ButtonProps = {
  label: string
  onPress: () => void
  kind?: 'primary' | 'secondary' | 'plain' | 'destructive'
  icon?: SFSymbol
  disabled?: boolean
  busy?: boolean
  style?: ViewStyle
}

export function Button({ label, onPress, kind = 'primary', icon, disabled, busy, style }: ButtonProps) {
  const c = useColors()
  const fill = kind === 'primary' ? c.text : kind === 'secondary' ? c.raised : 'transparent'
  const ink = kind === 'primary' ? c.bg : kind === 'destructive' ? c.disputed : kind === 'plain' ? c.accent : c.text
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityState={{ busy: !!busy }}
      disabled={disabled || busy}
      onPress={() => {
        Haptics.selectionAsync()
        onPress()
      }}
      style={({ pressed }) => [
        s.button,
        { backgroundColor: fill, opacity: disabled ? 0.4 : pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
        kind === 'secondary' && { borderWidth: StyleSheet.hairlineWidth, borderColor: c.line },
        kind === 'plain' && { height: 44, paddingHorizontal: 8 },
        style
      ]}
    >
      {busy ? <ActivityIndicator color={ink} /> : icon ? <Icon name={icon} color={ink} size={16} /> : null}
      <Text style={[type.label, { color: ink, fontSize: 17 }]}>{label}</Text>
    </Pressable>
  )
}

// Liquid Glass where the OS has it, a quiet blurred-looking fill where it doesn't.
export function Glass({ children, style, interactive }: { children: ReactNode; style?: ViewStyle; interactive?: boolean }) {
  const c = useColors()
  if (isLiquidGlassAvailable()) {
    return (
      <GlassView glassEffectStyle='regular' isInteractive={interactive} style={style}>
        {children}
      </GlassView>
    )
  }
  return <View style={[{ backgroundColor: c.card, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line }, style]}>{children}</View>
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle | ViewStyle[] }) {
  const c = useColors()
  return <View style={[s.card, { backgroundColor: c.card, borderColor: c.line }, style]}>{children}</View>
}

export function SectionTitle({ children, trailing }: { children: string; trailing?: ReactNode }) {
  const c = useColors()
  return (
    <View style={s.sectionTitle}>
      <Text style={[type.label, { color: c.secondary }]}>{children}</Text>
      {trailing}
    </View>
  )
}

export function Field(props: React.ComponentProps<typeof TextInput> & { label?: string; hint?: string; error?: string | null }) {
  const c = useColors()
  const { label, hint, error, style, ...rest } = props
  return (
    <View style={{ gap: space.sm }}>
      {label && <Text style={[type.label, { color: c.text }]}>{label}</Text>}
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.muted}
        style={[s.input, type.body, { color: c.text, backgroundColor: c.card, borderColor: error ? c.disputed : c.line }, style]}
        {...rest}
      />
      {error ? <Text style={[type.caption, { color: c.disputed }]}>{error}</Text> : hint ? <Text style={[type.caption, { color: c.muted }]}>{hint}</Text> : null}
    </View>
  )
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const c = useColors()
  return (
    <View style={[s.segmented, { backgroundColor: c.raised }]}>
      {options.map((o) => {
        const on = o.value === value
        return (
          <Pressable
            key={o.value}
            accessibilityRole='tab'
            accessibilityState={{ selected: on }}
            onPress={() => {
              Haptics.selectionAsync()
              onChange(o.value)
            }}
            style={[s.segment, on && { backgroundColor: c.thumb, shadowColor: c.shadow, shadowOpacity: 1, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } }]}
          >
            <Text style={[type.callout, { color: on ? c.text : c.secondary, fontWeight: on ? '600' : '400' }]}>{o.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

export function Avatar({ initials, size = 44 }: { initials: string; size?: number }) {
  const c = useColors()
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.raised, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontFamily: 'Newsreader_500Medium', fontSize: size * 0.4, color: c.secondary }}>{initials}</Text>
    </View>
  )
}

// A full-screen message for empty, error and waiting states.
export function Message({ icon, title, body, action }: { icon: SFSymbol; title: string; body: string; action?: ReactNode }) {
  const c = useColors()
  return (
    <View style={s.message}>
      <View style={[s.messageIcon, { backgroundColor: c.raised }]}>
        <Icon name={icon} size={24} color={c.secondary} />
      </View>
      <Text accessibilityRole='header' style={[type.heading, { color: c.text, textAlign: 'center' }]}>{title}</Text>
      <Text style={[type.callout, { color: c.secondary, textAlign: 'center', maxWidth: 360 }]}>{body}</Text>
      {action && <View style={{ marginTop: space.sm }}>{action}</View>}
    </View>
  )
}

// A placeholder block that breathes once a second while content loads.
export function Skeleton({ width, height, style }: { width: number | `${number}%`; height: number; style?: ViewStyle }) {
  const c = useColors()
  const fade = useRef(new Animated.Value(0.5)).current
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(fade, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(fade, { toValue: 0.5, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true })
      ])
    )
    loop.start()
    return () => loop.stop()
  }, [fade])
  return <Animated.View style={[{ width, height, borderRadius: 6, backgroundColor: c.raised, opacity: fade }, style]} />
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space.md }, style]}>{children}</View>
}

export function Divider() {
  const c = useColors()
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.line }} />
}

export function ProgressBar({ value }: { value: number }) {
  const c = useColors()
  const w = useRef(new Animated.Value(value)).current
  useEffect(() => {
    Animated.timing(w, { toValue: value, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start()
  }, [value, w])
  return (
    <View
      accessible
      accessibilityRole='progressbar'
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      style={{ height: 4, borderRadius: 2, backgroundColor: c.raised, overflow: 'hidden' }}
    >
      <Animated.View style={{ height: 4, borderRadius: 2, backgroundColor: c.text, width: w.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} />
    </View>
  )
}

const s = StyleSheet.create({
  button: {
    height: 50,
    paddingHorizontal: space.xl,
    borderRadius: 25,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm
  },
  card: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, padding: space.xl },
  sectionTitle: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: space.sm },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.control, paddingHorizontal: space.md, paddingVertical: space.md, minHeight: 48 },
  segmented: { flexDirection: 'row', borderRadius: 10, padding: 2 },
  segment: { flex: 1, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm },
  message: { alignItems: 'center', justifyContent: 'center', gap: space.md, paddingHorizontal: space.xxxl, paddingVertical: space.huge },
  messageIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: space.xs }
})
