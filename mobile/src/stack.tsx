// Header options every tab's stack shares: large titles over a glass bar.
import { useColors } from './theme'

export function useStackOptions() {
  const c = useColors()
  return {
    headerLargeTitle: true,
    headerTransparent: true,
    headerLargeTitleShadowVisible: false,
    headerShadowVisible: false,
    headerBackButtonDisplayMode: 'minimal' as const,
    headerTintColor: c.text,
    headerLargeTitleStyle: { fontFamily: 'Newsreader_500Medium', color: c.text },
    headerTitleStyle: { color: c.text },
    contentStyle: { backgroundColor: c.bg }
  }
}
