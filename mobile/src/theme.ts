// Design tokens. See docs/design/direction.md for why they are what they are.
import { useColorScheme } from 'react-native'

const light = {
  bg: '#F7F4EE',
  card: '#FDFBF7',
  raised: '#EFE9DF',
  thumb: '#FDFBF7',
  paper: '#FBF8F2',
  line: 'rgba(31,27,22,0.10)',
  text: '#1F1B16',
  secondary: '#5E554A',
  muted: '#7B7266',
  accent: '#B8361E',
  onAccent: '#FFFFFF',
  confirmed: '#2F7A4F',
  disputed: '#B8361E',
  open: '#7B7266',
  ledgerLine: 'rgba(31,27,22,0.06)',
  shadow: 'rgba(31,27,22,0.10)'
}

const dark: typeof light = {
  bg: '#161513',
  card: '#1C1A18',
  raised: '#262421',
  thumb: '#45413B',
  paper: '#22201D',
  line: 'rgba(239,233,222,0.09)',
  text: '#EFE9DE',
  secondary: '#AAA398',
  muted: '#8A847A',
  accent: '#E2674B',
  onAccent: '#1B0E09',
  confirmed: '#5FB585',
  disputed: '#E2674B',
  open: '#8A847A',
  ledgerLine: 'rgba(239,233,222,0.05)',
  shadow: 'rgba(0,0,0,0.4)'
}

export type Colors = typeof light

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32, huge: 48 }

export const radius = { control: 10, card: 16, sheet: 24 }

// SF Pro for the interface, Newsreader for headlines and money.
export const font = {
  display: 'Newsreader_500Medium',
  displayRegular: 'Newsreader_400Regular',
  mono: 'Menlo'
}

export const type = {
  hero: { fontFamily: font.display, fontSize: 40, lineHeight: 44, letterSpacing: -0.6 },
  title: { fontFamily: font.display, fontSize: 30, lineHeight: 34, letterSpacing: -0.3 },
  heading: { fontFamily: font.display, fontSize: 22, lineHeight: 26 },
  money: { fontFamily: font.display, fontSize: 34, lineHeight: 38, fontVariant: ['tabular-nums' as const] },
  body: { fontSize: 17, lineHeight: 24 },
  callout: { fontSize: 15, lineHeight: 20 },
  label: { fontSize: 15, lineHeight: 20, fontWeight: '500' as const },
  caption: { fontSize: 13, lineHeight: 18 },
  figure: { fontSize: 13, lineHeight: 18, fontFamily: font.mono, fontVariant: ['tabular-nums' as const] }
}

export const motion = { quick: 150, enter: 250 }
