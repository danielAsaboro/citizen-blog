import { Redirect } from 'expo-router'
import { useStore } from '../src/data/store'

export default function Index() {
  const { onboarded } = useStore()
  return <Redirect href={onboarded ? '/reports' : '/onboarding'} />
}
