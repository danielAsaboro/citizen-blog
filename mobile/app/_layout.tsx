import { Stack } from 'expo-router'
import { useFonts, Newsreader_400Regular, Newsreader_500Medium } from '@expo-google-fonts/newsreader'
import { ThemeProvider, DarkTheme, DefaultTheme } from '@react-navigation/native'
import { useColorScheme } from 'react-native'
import { selectOnboarded, selectStarted, useAppSelector } from '../src/store'
import { StoreProvider } from '../src/store/provider'
import { useColors } from '../src/theme'

export default function Root() {
  const [loaded] = useFonts({ Newsreader_400Regular, Newsreader_500Medium })
  if (!loaded) return null
  return (
    <StoreProvider>
      <Navigation />
    </StoreProvider>
  )
}

function Navigation() {
  const dark = useColorScheme() === 'dark'
  const c = useColors()
  const onboarded = useAppSelector(selectOnboarded)
  const started = useAppSelector(selectStarted)
  // Wait for the peer to say whether a blog is already joined, so a returning
  // reader doesn't see onboarding flash past.
  if (!started) return null
  const base = dark ? DarkTheme : DefaultTheme
  const theme = { ...base, colors: { ...base.colors, primary: c.accent, background: c.bg, card: c.bg, text: c.text, border: c.line } }

  return (
    <ThemeProvider value={theme}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name='index' />
        <Stack.Protected guard={!onboarded}>
          <Stack.Screen name='onboarding' />
        </Stack.Protected>
        <Stack.Protected guard={onboarded}>
          <Stack.Screen name='(tabs)' />
          <Stack.Screen name='compose' options={{ presentation: 'modal' }} />
          <Stack.Screen name='evidence' options={{ presentation: 'modal' }} />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  )
}
