// Posting a report and voting on one: the worklet proves membership and sends
// in one call, a few seconds on an iPad, so the screen says how far along it
// is and how it ended, whatever the worklet does.

import { beforeEach, expect, test } from '@jest/globals'
import { act, screen } from '@testing-library/react-native'
import { advance, back, go, launch, shown, user as press, worklet } from './app'

beforeEach(() => worklet.returning())

type User = ReturnType<typeof press>

// The compose sheet is a modal over the tabs
async function writeReport(user: User) {
  await go('/compose')
  await user.press(screen.getByRole('button', { name: 'AO Ada Obi' }))
  await user.type(
    screen.getByPlaceholderText('One line, like a headline'),
    'Bridge repairs billed twice'
  )
  await user.type(screen.getByLabelText('Amount'), '120000000')
  expect(screen.getByText('₦120m')).toBeOnTheScreen()
  await user.type(screen.getByLabelText('Source'), 'https://example.org/bridge.pdf')
}

const progress = () => screen.getByRole('progressbar')
// How full the bar is, as VoiceOver reads it (percent)
const percent = () => progress().props.accessibilityValue.now as number

test('a report is proved, sent, and on the record', async () => {
  const user = press()
  const app = await launch('/')
  await go('/compose')

  // Nothing is sent until the report says who, what, how much and where from
  await user.press(screen.getByRole('button', { name: 'Post report' }))
  expect(screen.getByText('Pick someone, or type a full name')).toBeOnTheScreen()
  expect(screen.getByText('Add a link to the document (https://…)')).toBeOnTheScreen()
  expect(worklet.sent('post')).toEqual([])

  await writeReport(user)
  const sent = worklet.hold('post')
  await user.press(screen.getByRole('button', { name: 'Post report' }))

  expect(screen.getByRole('header', { name: 'Proving you’re a member' })).toBeOnTheScreen()
  expect(progress()).toHaveAccessibilityValue({ now: 0 })
  expect(screen.getByText('about 6 s')).toBeOnTheScreen()

  // The bar is an estimate from the clock
  await advance(3500)
  expect(percent()).toBeCloseTo(50, -1)
  expect(screen.getByText('about 4 s')).toBeOnTheScreen()
  // and holds short of full until the worklet answers
  await advance(10_000)
  expect(progress()).toHaveAccessibilityValue({ now: 95 })

  const req = await sent
  expect(req.args).toEqual({
    mode: 'pseudonym',
    allowSmallGroup: false,
    body: {
      politician: { slug: 'ada-obi', name: 'Ada Obi', office: 'Governor' },
      title: 'Bridge repairs billed twice',
      claims: [
        {
          kind: 'contract',
          amount: 12_000_000_000,
          currency: 'NGN',
          date: '2026-12-11',
          source: { url: 'https://example.org/bridge.pdf', label: 'example.org/bridge.pdf' }
        }
      ]
    }
  })
  await act(async () => worklet.reply(req, { id: 'post-bridge' }))

  expect(screen.getByRole('header', { name: 'Your report is on the record' })).toBeOnTheScreen()
  expect(screen.queryByRole('progressbar')).not.toBeOnTheScreen()
  await user.press(screen.getByRole('button', { name: 'Done' }))
  expect(app.pathname()).toBe('/reports')
})

test('a post the worklet refuses says why, and can be tried again', async () => {
  const user = press()
  await launch('/')
  await writeReport(user)
  await user.press(screen.getByRole('tab', { name: 'Nobody' }))
  worklet.fail('post', 'the editors have not set a day yet')

  await user.press(screen.getByRole('button', { name: 'Post report' }))

  expect(screen.getByRole('header', { name: 'Not sent yet' })).toBeOnTheScreen()
  expect(
    screen.getByText('The editors haven’t opened today yet, so anonymous posts are paused.')
  ).toBeOnTheScreen()
  expect(worklet.sent('post')).toEqual([expect.objectContaining({ mode: 'burner' })])

  // The editors open the day; the same report goes through
  worklet.failures.clear()
  await user.press(screen.getByRole('button', { name: 'Try again' }))
  expect(screen.getByRole('header', { name: 'Your report is on the record' })).toBeOnTheScreen()
  expect(screen.getByText(/It carries no pseudonym/)).toBeOnTheScreen()
  expect(worklet.sent('post')).toHaveLength(2)
})

test('the worklet stopping mid-proof ends in Not sent yet, not an endless spinner', async () => {
  const user = press()
  await launch('/')
  await writeReport(user)
  const sent = worklet.hold('post')
  await user.press(screen.getByRole('button', { name: 'Post report' }))
  await sent
  await advance(2000)
  expect(screen.getByRole('header', { name: 'Proving you’re a member' })).toBeOnTheScreen()

  await act(async () => worklet.crash())

  expect(screen.getByRole('header', { name: 'Not sent yet' })).toBeOnTheScreen()
  expect(
    screen.getByText('The app’s peer stopped, so this wasn’t sent. Reopen the app to try again.')
  ).toBeOnTheScreen()
  expect(screen.queryByRole('progressbar')).not.toBeOnTheScreen()

  // Trying again on a stopped worklet fails at once, rather than waiting forever
  await user.press(screen.getByRole('button', { name: 'Try again' }))
  await advance(10_000)
  expect(screen.getByRole('header', { name: 'Not sent yet' })).toBeOnTheScreen()
})

test('a vote that finishes late does not take over a newer one', async () => {
  const user = press()
  await launch('/')

  // Confirm the clinic report, then leave before the worklet answers
  await user.press(shown().getByRole('button', { name: /Clinic budget spent on cars/ }))
  await user.press(shown().getByRole('button', { name: 'Confirm' }))
  const first = worklet.hold('vote')
  await user.press(shown().getByRole('button', { name: 'Confirm' }))
  expect((await first).args).toEqual({ post: 'post-clinic', stance: 'confirm', note: '' })
  expect(shown().getByRole('header', { name: 'Proving you’re a member' })).toBeOnTheScreen()
  await back()

  // Dispute the road report
  await user.press(shown().getByRole('button', { name: /Road contract paid twice/ }))
  await user.press(shown().getByRole('button', { name: 'Dispute' }))
  const second = worklet.hold('vote')
  await user.type(shown().getByPlaceholderText(/What’s wrong with it/), 'The PDF is a draft')
  await user.press(shown().getByRole('button', { name: 'Dispute' }))
  expect((await second).args).toEqual({
    post: 'post-road',
    stance: 'dispute',
    note: 'The PDF is a draft'
  })
  await advance(3500)

  // The first vote's answer arrives now: the card stays on the second
  await act(async () => worklet.reply(await first, null))
  expect(shown().getByRole('header', { name: 'Proving you’re a member' })).toBeOnTheScreen()
  expect(shown().queryByRole('header', { name: 'Confirmation counted' })).not.toBeOnTheScreen()
  expect(percent()).toBeCloseTo(50, -1)

  await act(async () => worklet.reply(await second, null))
  expect(shown().getByRole('header', { name: 'Dispute counted' })).toBeOnTheScreen()
})

test('closing the sheet mid-proof leaves a fresh form for the next report', async () => {
  const user = press()
  await launch('/')
  await writeReport(user)
  const sent = worklet.hold('post')
  await user.press(screen.getByRole('button', { name: 'Post report' }))
  expect(screen.getByRole('header', { name: 'Proving you’re a member' })).toBeOnTheScreen()

  // Swiped away while the worklet is still proving
  await back()
  await go('/compose')
  expect(screen.queryByRole('progressbar')).not.toBeOnTheScreen()
  expect(screen.getByRole('button', { name: 'Post report' })).toBeOnTheScreen()

  // The old proof finishing later does not take over the new form
  await act(async () => worklet.reply(await sent, { id: 'post-bridge' }))
  expect(
    screen.queryByRole('header', { name: 'Your report is on the record' })
  ).not.toBeOnTheScreen()
  expect(screen.getByRole('button', { name: 'Post report' })).toBeOnTheScreen()
})
