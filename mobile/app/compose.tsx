// Write a report: who, what happened, the money and its source, and how to
// sign it. Then prove membership and send, or keep it if no peer is around.
import { useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { provingDismissed, publishPost, useBurnerSlotsLeft, usePoliticians, useProving } from '../src/store'
import type { ClaimKind, Draft } from '../src/data/types'
import { kindLabel, nairaShort } from '../src/format'
import { ProvingCard } from '../src/proving'
import { radius, space, type, useColors } from '../src/theme'
import { Avatar, Button, Field, Icon, SectionTitle, Segmented } from '../src/ui'

const KINDS: ClaimKind[] = ['contract', 'budget', 'asset', 'expense', 'donation']

const empty: Draft = {
  politician: null,
  newPolitician: '',
  title: '',
  text: '',
  kind: 'contract',
  amount: '',
  date: new Date().toISOString().slice(0, 10),
  source: '',
  mode: 'pseudonym'
}

export default function Compose() {
  const c = useColors()
  const politicians = usePoliticians()
  const proving = useProving()
  const burnerSlotsLeft = useBurnerSlotsLeft()
  const insets = useSafeAreaInsets()
  const [d, setD] = useState<Draft>(empty)
  const [touched, setTouched] = useState(false)
  const update = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }))

  // Swiping the sheet away mid-proof leaves no old card for the next report
  useEffect(() => () => {
    provingDismissed()
  }, [])

  const amount = Number(d.amount.replace(/[^0-9.]/g, ''))
  const errors = {
    who: !d.politician && d.newPolitician.trim().length < 3 ? 'Pick someone, or type a full name' : null,
    title: d.title.trim().length < 8 ? 'Say what happened in a line' : null,
    amount: !amount ? 'Enter the amount in naira' : null,
    source: !/^https:\/\/\S{3,}$/.test(d.source.trim()) ? 'Add a link to the document (https://…)' : null
  }
  const valid = !Object.values(errors).some(Boolean)
  const noBurners = d.mode === 'burner' && burnerSlotsLeft === 0

  if (proving.phase !== 'idle') {
    return (
      <View style={[cs.sheet, { backgroundColor: c.bg, paddingBottom: insets.bottom + space.xl }]}>
        <ProvingCard
          proving={proving}
          doneTitle='Your report is on the record'
          doneBody={
            d.mode === 'burner'
              ? 'It carries no pseudonym, so nothing links it to you or to your other posts.'
              : 'Members can now confirm or dispute it. Confirmations raise your pseudonym’s reputation.'
          }
          onDone={() => {
            provingDismissed()
            router.back()
          }}
          onRetry={() => publishPost(d)}
        />
      </View>
    )
  }

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={[cs.scroll, { paddingBottom: insets.bottom + space.xl }]}
      keyboardShouldPersistTaps='handled'
      automaticallyAdjustKeyboardInsets
    >
      <View style={cs.head}>
        <Button kind='plain' label='Cancel' onPress={() => router.back()} />
        <Text style={[type.label, { color: c.text, fontSize: 17 }]}>New report</Text>
        <View style={{ width: 64 }} />
      </View>

      <View style={{ gap: space.sm }}>
        <SectionTitle>Who</SectionTitle>
        <View style={cs.people}>
          {politicians.map((p) => {
            const on = d.politician?.slug === p.slug
            return (
              <Pressable
                key={p.slug}
                accessibilityRole='button'
                accessibilityState={{ selected: on }}
                onPress={() => update({ politician: on ? null : p, newPolitician: '' })}
                style={[cs.person, { backgroundColor: on ? c.raised : c.card, borderColor: on ? c.text : c.line }]}
              >
                <Avatar initials={p.initials} size={32} />
                <Text style={[type.callout, { color: c.text }]} numberOfLines={1}>
                  {p.name}
                </Text>
              </Pressable>
            )
          })}
        </View>
        {!d.politician && (
          <Field placeholder='Someone else: full name and office' value={d.newPolitician} onChangeText={(t) => update({ newPolitician: t })} error={touched ? errors.who : null} />
        )}
      </View>

      <View style={{ gap: space.md }}>
        <SectionTitle>What happened</SectionTitle>
        <Field placeholder='One line, like a headline' value={d.title} onChangeText={(t) => update({ title: t })} error={touched ? errors.title : null} />
        <Field
          placeholder='What you found and how you know. Leave out anything that could identify you.'
          value={d.text}
          onChangeText={(t) => update({ text: t })}
          multiline
          style={{ minHeight: 120, textAlignVertical: 'top' }}
        />
      </View>

      <View style={{ gap: space.md }}>
        <SectionTitle>The money</SectionTitle>
        <View style={cs.kinds}>
          {KINDS.map((k) => (
            <Pressable
              key={k}
              accessibilityRole='button'
              accessibilityState={{ selected: d.kind === k }}
              onPress={() => update({ kind: k })}
              style={[cs.kind, { backgroundColor: d.kind === k ? c.text : c.card, borderColor: d.kind === k ? c.text : c.line }]}
            >
              <Text style={[type.callout, { color: d.kind === k ? c.bg : c.text }]}>{kindLabel[k]}</Text>
            </Pressable>
          ))}
        </View>
        <Field
          label='Amount'
          placeholder='₦0'
          keyboardType='decimal-pad'
          value={d.amount}
          onChangeText={(t) => update({ amount: t })}
          error={touched ? errors.amount : null}
          hint={amount ? nairaShort(amount * 100) : undefined}
        />
        <Field label='Date on the document' placeholder='YYYY-MM-DD' value={d.date} onChangeText={(t) => update({ date: t })} />
        <Field
          label='Source'
          placeholder='https://'
          keyboardType='url'
          autoCapitalize='none'
          value={d.source}
          onChangeText={(t) => update({ source: t })}
          error={touched ? errors.source : null}
        />
      </View>

      <View style={{ gap: space.md }}>
        <SectionTitle>Sign it as</SectionTitle>
        <Segmented<'pseudonym' | 'burner'>
          value={d.mode}
          onChange={(mode) => update({ mode })}
          options={[
            { value: 'pseudonym', label: 'My pseudonym' },
            { value: 'burner', label: 'Nobody' }
          ]}
        />
        <View style={[cs.modeNote, { backgroundColor: c.raised }]}>
          <Icon name={d.mode === 'pseudonym' ? 'person.text.rectangle' : 'eye.slash'} size={16} />
          <Text style={[type.caption, { color: c.secondary, flex: 1 }]}>
            {d.mode === 'pseudonym'
              ? 'Builds your reputation. Your reports can be linked to each other, but never to you.'
              : noBurners
                ? 'You’ve used today’s 3 anonymous posts. They reset tomorrow.'
                : `Can’t be linked to you or your other posts, and earns no reputation. ${burnerSlotsLeft} of 3 left today.`}
          </Text>
        </View>
      </View>
      <Button
        label='Post report'
        disabled={noBurners}
        onPress={() => {
          setTouched(true)
          if (valid) publishPost(d)
        }}
      />
    </ScrollView>
  )
}

const cs = StyleSheet.create({
  scroll: { padding: space.xl, gap: space.xxl, maxWidth: 640, width: '100%', alignSelf: 'center' },
  sheet: { flex: 1, padding: space.xxl, gap: space.xl, justifyContent: 'center', maxWidth: 640, width: '100%', alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  people: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: space.xs, paddingRight: space.md, height: 44, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  kind: { height: 36, paddingHorizontal: space.lg, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, justifyContent: 'center' },
  modeNote: { flexDirection: 'row', gap: space.md, padding: space.lg, borderRadius: radius.control, alignItems: 'flex-start' }
})
