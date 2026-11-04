// Native iOS tabs: Liquid Glass on iOS 26, the system tab bar before it.
import { NativeTabs } from 'expo-router/unstable-native-tabs'
import { useColors } from '../../src/theme'

export default function TabsLayout() {
  const c = useColors()
  return (
    <NativeTabs tintColor={c.accent} minimizeBehavior='onScrollDown'>
      <NativeTabs.Trigger name='reports'>
        <NativeTabs.Trigger.Icon sf={{ default: 'doc.text', selected: 'doc.text.fill' }} />
        <NativeTabs.Trigger.Label>Reports</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name='politicians'>
        <NativeTabs.Trigger.Icon sf={{ default: 'building.columns', selected: 'building.columns.fill' }} />
        <NativeTabs.Trigger.Label>Politicians</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name='you'>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} />
        <NativeTabs.Trigger.Label>You</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  )
}
