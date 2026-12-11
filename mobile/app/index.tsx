import { Redirect } from 'expo-router'
import { selectOnboarded, useAppSelector } from '../src/store'

export default function Index() {
  const onboarded = useAppSelector(selectOnboarded)
  return <Redirect href={onboarded ? '/reports' : '/onboarding'} />
}
