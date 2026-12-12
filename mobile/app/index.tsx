import { Redirect } from 'expo-router'
import { useOnboarded } from '../src/store'

export default function Index() {
  const onboarded = useOnboarded()
  return <Redirect href={onboarded ? '/reports' : '/onboarding'} />
}
