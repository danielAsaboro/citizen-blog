// A document a claim cites, opened from this device's checked copy.
import { Stack, useLocalSearchParams } from 'expo-router'
import { WebView } from 'react-native-webview'
import { useColors } from '../src/theme'

export default function Evidence() {
  const c = useColors()
  const { path, label } = useLocalSearchParams<{ path: string; label?: string }>()
  const dir = path.slice(0, path.lastIndexOf('/'))
  return (
    <>
      <Stack.Screen options={{ title: label || 'Document', headerShown: true }} />
      <WebView
        source={{ uri: 'file://' + path }}
        allowingReadAccessToURL={'file://' + dir}
        originWhitelist={['file://*']}
        style={{ flex: 1, backgroundColor: c.bg }}
      />
    </>
  )
}
