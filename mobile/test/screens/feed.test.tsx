// The Reports tab: what the worklet holds, drawn as a list that keeps up with
// new posts and with the clock.

import { beforeEach, expect, test } from '@jest/globals'
import { act } from '@testing-library/react-native'
import { advance, launch, shown, user as press, worklet } from './app'
import { POSTED, blog, changed, post } from './fixtures'

beforeEach(() => worklet.returning())

test('lists the blog’s reports, newest first, and filters them by status', async () => {
  const user = press()
  await launch('/')

  expect(shown().getByText('2 peers · synced 3 min ago')).toBeOnTheScreen()
  expect(rows()).toEqual([
    expect.stringContaining('Road contract paid twice'),
    expect.stringContaining('Clinic budget spent on cars')
  ])
  expect(shown().getByRole('button', { name: /Road contract paid twice/ })).toHaveTextContent(
    /₦4.5m.*Pseudonym p3 · 0 votes · 3 min ago/
  )
  expect(shown().getByRole('button', { name: /Clinic budget spent on cars/ })).toHaveTextContent(
    /Anonymous · 1 vote/
  )

  await user.press(shown().getByRole('tab', { name: 'Confirmed' }))
  expect(shown().getByRole('tab', { name: 'Confirmed' })).toBeSelected()
  expect(shown().queryByText('Road contract paid twice')).not.toBeOnTheScreen()
  expect(shown().getByText('Clinic budget spent on cars')).toBeOnTheScreen()

  await user.press(shown().getByRole('tab', { name: 'Disputed' }))
  expect(shown().getByRole('header', { name: 'No disputed reports' })).toBeOnTheScreen()
})

test('an empty blog with no peers says so, and lets a member write the first report', async () => {
  const user = press()
  worklet.returning(blog({ peers: 0 }, []))
  const app = await launch('/')

  expect(shown().getByRole('header', { name: 'No reports yet' })).toBeOnTheScreen()
  // Just opened: still looking
  expect(shown().getByText('Finding peers')).toBeOnTheScreen()

  // Twenty seconds on, nobody has answered: the banner says what that means
  await advance(20_000)
  expect(shown().queryByText('Finding peers')).not.toBeOnTheScreen()
  const offline = shown().getByRole('button', { name: /No peers right now/ })
  expect(offline).toHaveTextContent(
    /^No peers right now\. You’re reading your copy from 3 min ago\./
  )

  // Tapping it looks again, and says so
  await user.press(offline)
  expect(worklet.sent('refresh')).toHaveLength(1)
  expect(shown().getByText('Finding peers')).toBeOnTheScreen()

  await user.press(shown().getByRole('button', { name: 'Write the first report' }))
  expect(app.pathname()).toBe('/compose')
})

test('a report that arrives from a peer appears at the top', async () => {
  await launch('/')
  expect(rows()).toHaveLength(2)

  const fresh = post(2, {
    id: 'post-fuel',
    at: POSTED,
    body: { ...post(2).body, title: 'Fuel subsidy paid to a shell company' }
  })
  await act(async () => worklet.push(changed({ peers: 3 }, [fresh])))

  expect(rows()).toEqual([
    expect.stringContaining('Fuel subsidy paid to a shell company'),
    expect.stringContaining('Road contract paid twice'),
    expect.stringContaining('Clinic budget spent on cars')
  ])
  expect(shown().getByText('3 peers · synced 3 min ago')).toBeOnTheScreen()
})

test('a row’s time keeps up with the clock, though the row itself is memoised', async () => {
  await launch('/')
  const road = () => shown().getByRole('button', { name: /Road contract paid twice/ })
  expect(road()).toHaveTextContent(/· 3 min ago$/)

  // Nothing about the post changes; only the store's 5-second clock moves
  await advance(60_000)
  expect(road()).toHaveTextContent(/· 4 min ago$/)

  await advance(2 * 60 * 60_000)
  expect(road()).toHaveTextContent(/· 2 h ago$/)
  expect(shown().getByRole('button', { name: /Clinic budget spent on cars/ })).toHaveTextContent(
    /· 2 h ago/
  )
})

// Each report row's text, top to bottom
const rows = () =>
  shown()
    .getAllByRole('button', { name: /Ada Obi/ })
    .map(textOf)

function textOf(node: { children: unknown[] }): string {
  return node.children
    .map((c) => (typeof c === 'string' ? c : textOf(c as { children: unknown[] })))
    .join(' ')
}
