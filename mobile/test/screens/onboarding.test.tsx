// A first launch: no member key and no blog yet. The welcome pages, making the
// key on this device, and joining a blog by its key.

import { beforeEach, expect, test } from '@jest/globals'
import { act } from '@testing-library/react-native'
import { launch, shown, user as press, worklet } from './app'
import { KEY, blog } from './fixtures'

beforeEach(() => worklet.reset())

test('a first launch walks from welcome to a member key and into the blog', async () => {
  const user = press()
  const app = await launch('/')

  expect(app.pathname()).toBe('/onboarding')
  expect(shown().getByText('Put public money on the record')).toBeOnTheScreen()
  await user.press(shown().getByRole('button', { name: 'Get started' }))

  expect(shown().getByRole('header', { name: 'How you stay hidden' })).toBeOnTheScreen()
  await user.press(shown().getByRole('button', { name: 'Continue' }))

  // The key is made by the worklet; the button says so while it works
  const created = worklet.hold('createIdentity')
  await user.press(shown().getByRole('button', { name: 'Create key' }))
  expect(shown().getByRole('button', { name: 'Creating your key' })).toBeBusy()
  expect(shown().getByText('Generating a secret only this device knows')).toBeOnTheScreen()
  await act(async () => worklet.reply(await created, { commitment: '9876543210'.repeat(7) }))

  expect(shown().getByRole('header', { name: 'Your member key' })).toBeOnTheScreen()
  expect(shown().getByText('98765432 … 76543210')).toBeOnTheScreen()
  await user.press(shown().getByRole('button', { name: 'Continue' }))

  expect(app.pathname()).toBe('/onboarding/join')
  // Opening a key works offline, so it waits for the blog to arrive from a peer
  worklet.state = null
  const joined = worklet.hold('join')
  await user.type(shown().getByPlaceholderText('Blog key or link'), `citizenblog://join/${KEY}`)
  await user.press(shown().getByRole('button', { name: 'Join' }))
  expect((await joined).args).toEqual({ key: KEY })
  expect(shown().getByRole('button', { name: 'Connecting' })).toBeBusy()
  expect(shown().getByText('Looking for people who have this blog')).toBeOnTheScreen()

  await act(async () => worklet.reply(await joined, { key: KEY }))
  // Not a member yet: an editor has to add the key first
  await act(async () => {
    worklet.joined = true
    worklet.push(blog({ membership: 'pending', members: 12, peers: 2 }))
  })

  expect(shown().getByRole('header', { name: 'You’re in' })).toBeOnTheScreen()
  expect(shown().getByText('Lagos Ledger')).toBeOnTheScreen()
  expect(shown().getByText('12 members · 2 peers online')).toBeOnTheScreen()
  expect(
    shown().getByText(/You can post and vote once an editor adds your member key/)
  ).toBeOnTheScreen()
  await user.press(shown().getByRole('button', { name: 'Start reading' }))

  expect(app.pathname()).toBe('/reports')
  expect(shown().getByText('Road contract paid twice')).toBeOnTheScreen()
  expect(
    shown().getByText('Posting and voting open once an editor adds your member key.')
  ).toBeOnTheScreen()
})

test('a mistyped key says what a key is, and a refused join says why', async () => {
  const user = press()
  worklet.commitment = '1'.repeat(70)
  await launch('/')
  await user.press(shown().getByRole('button', { name: 'I have an invite link' }))

  const field = shown().getByPlaceholderText('Blog key or link')
  await user.type(field, 'lagos-ledger')
  await user.press(shown().getByRole('button', { name: 'Join' }))
  expect(shown().getByText(/That isn’t a blog key/)).toBeOnTheScreen()
  expect(worklet.sent('join')).toEqual([])

  // Typing again clears the error
  await user.clear(field)
  expect(shown().queryByText(/That isn’t a blog key/)).not.toBeOnTheScreen()

  worklet.fail('join', 'Error: not a member of this group')
  await user.type(field, KEY)
  await user.press(shown().getByRole('button', { name: 'Join' }))

  expect(
    shown().getByText('An editor hasn’t added your member key to this blog yet.')
  ).toBeOnTheScreen()
  // Not left spinning: the key can be fixed and tried again
  expect(shown().getByRole('button', { name: 'Join' })).toBeEnabled()
})

test('an invite link opens the join step with its key filled in', async () => {
  const user = press()
  // citizenblog://join/<key>, as +native-intent.tsx receives it
  const app = await launch(`/join/${KEY}`)

  expect(app.pathname()).toBe('/onboarding/join')
  expect(shown().getByPlaceholderText('Blog key or link')).toHaveDisplayValue(KEY)
  await user.press(shown().getByRole('button', { name: 'Join' }))

  expect(worklet.sent('join')).toEqual([{ key: KEY }])
  expect(shown().getByRole('header', { name: 'You’re in' })).toBeOnTheScreen()
})

test('a returning reader opens on the feed, without onboarding flashing past', async () => {
  worklet.returning()
  // Until the worklet says a blog is joined, the app draws nothing
  const started = worklet.hold('start')
  const app = await launch('/')
  expect(shown().queryByText('Put public money on the record')).not.toBeOnTheScreen()
  expect(shown().queryByRole('button')).not.toBeOnTheScreen()

  await act(async () => worklet.reply(await started, { commitment: '1'.repeat(70), blog: KEY }))

  expect(app.pathname()).toBe('/reports')
  expect(shown().getByText('Road contract paid twice')).toBeOnTheScreen()
  expect(shown().queryByText('Put public money on the record')).not.toBeOnTheScreen()
})
