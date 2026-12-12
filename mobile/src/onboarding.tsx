// The frame every onboarding step shares: content in a readable column, the
// actions pinned to the bottom, and a quiet step count.
import type { ReactNode } from 'react'
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { space, type, useColors } from './theme'

export function Step({ step, title, body, children, actions }: { step?: number; title: string; body?: string; children?: ReactNode; actions: ReactNode }) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  // On a tall screen the step sits at the optical centre, not stuck to the top.
  const tall = useWindowDimensions().height > 900
  return (
    // The actions ride above the keyboard, so Join is never hidden behind it.
    <KeyboardAvoidingView behavior='padding' style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView keyboardShouldPersistTaps='handled' contentContainerStyle={[o.scroll, { paddingTop: insets.top + 72 }, tall && { justifyContent: 'center', paddingBottom: 160 }]}>
        <View style={o.column}>
          {step && <Text style={[type.figure, { color: c.muted }]}>Step {step} of 3</Text>}
          <Text accessibilityRole='header' style={[type.title, { color: c.text }]}>{title}</Text>
          {body && <Text style={[type.body, { color: c.secondary }]}>{body}</Text>}
          {children}
        </View>
      </ScrollView>
      <View style={[o.actions, { paddingBottom: insets.bottom + space.xl }]}>
        <View style={[o.column, { gap: space.sm }]}>{actions}</View>
      </View>
    </KeyboardAvoidingView>
  )
}

const o = StyleSheet.create({
  scroll: { paddingHorizontal: space.xxl, paddingBottom: space.huge, flexGrow: 1 },
  column: { width: '100%', maxWidth: 520, alignSelf: 'center', gap: space.lg },
  actions: { paddingHorizontal: space.xxl, paddingTop: space.md }
})
