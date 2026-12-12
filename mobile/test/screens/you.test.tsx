// The You tab: this device's pseudonym and standing, its member key, and the
// blog it has joined.

import { beforeEach, expect, test } from '@jest/globals'
import { go, launch, shown, user as press, worklet } from './app'
import { blog } from './fixtures'

const PSEUDONYM = 'a1b2c3d4'.repeat(8)

beforeEach(() =>
  worklet.returning(
    blog({
      pseudonym: PSEUDONYM,
      reputation: { pseudonym: PSEUDONYM, score: 3, posts: 1, votes: 2 },
      burnerSlotsLeft: 2
    })
  )
)

test('shows the pseudonym, its standing and the blog, and the key on request', async () => {
  const user = press()
  await launch('/')
  await go('/you')

  expect(shown().getByText('Vetted member')).toBeOnTheScreen()
  expect(shown().getByText('a1b2 c3d4')).toBeOnTheScreen()
  // +3 reputation: each vote counts three times (lib/reputation.js)
  expect(shown().getByText('+3')).toBeOnTheScreen()
  expect(shown().getByText('×3')).toBeOnTheScreen()
  expect(shown().getByText('Lagos Ledger')).toBeOnTheScreen()
  expect(shown().getByText('12 members')).toBeOnTheScreen()
  expect(shown().getByText('2 of 3')).toBeOnTheScreen()

  // The member key stays folded away until asked for
  const show = shown().getByRole('button', { name: 'Show to an editor' })
  expect(show).toBeCollapsed()
  expect(shown().queryByText('12345678 … 34567890')).not.toBeOnTheScreen()
  await user.press(show)
  expect(show).toBeExpanded()
  expect(shown().getByText('12345678 … 34567890')).toBeOnTheScreen()
})

test('leaving the blog goes back to the start, unless the worklet refuses', async () => {
  const user = press()
  const app = await launch('/')
  await go('/you')

  worklet.fail('leave', 'busy')
  await user.press(shown().getByRole('button', { name: 'Leave this blog' }))
  expect(app.pathname()).toBe('/you')

  worklet.failures.clear()
  await user.press(shown().getByRole('button', { name: 'Leave this blog' }))

  expect(worklet.sent('leave')).toHaveLength(2)
  expect(app.pathname()).toBe('/onboarding')
  expect(shown().getByText('Put public money on the record')).toBeOnTheScreen()
})
