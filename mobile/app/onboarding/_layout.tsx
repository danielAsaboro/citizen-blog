import { Stack } from 'expo-router'
import { useColors } from '../../src/theme'

export default function OnboardingLayout() {
  const c = useColors()
  return (
    <Stack
      screenOptions={{
        headerTransparent: true,
        headerTitle: '',
        headerBackButtonDisplayMode: 'minimal',
        headerTintColor: c.text,
        contentStyle: { backgroundColor: c.bg }
      }}
    >
      <Stack.Screen name='index' options={{ headerShown: false }} />
    </Stack>
  )
}
