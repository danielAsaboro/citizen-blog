import { Stack } from 'expo-router'
import { useStackOptions } from '../../../src/stack'

export default function Layout() {
  return <Stack screenOptions={useStackOptions()} />
}
