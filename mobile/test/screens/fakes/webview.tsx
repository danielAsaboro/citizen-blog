// react-native-webview has no native view under Jest. peer.tsx renders a
// hidden one for the fallback prover; this draws nothing in its place.
import { forwardRef } from 'react'
import { View } from 'react-native'

export const WebView = forwardRef<View, object>(function WebView(_props, ref) {
  return <View ref={ref} />
})
export type WebViewMessageEvent = { nativeEvent: { data: string } }
export default WebView
