// Xcode 27 refuses pod targets that still declare iOS 9 (SDWebImage's resource bundle does).
// Raise every pod target to iOS 16 (expo-router's link previews need it) after `pod install`.
//
// Also: iden3's CircomWitnesscalc pod keeps its C headers in a folder whose
// name has Cyrillic letters, and as a static library (no use_frameworks!)
// they are never copied anywhere the umbrella header can find them. Point
// that target's header search path at the folder instead of switching every
// pod to frameworks.
const { withDangerousMod } = require('expo/config-plugins')
const fs = require('fs')
const path = require('path')

const MARK = '# citizen-blog: pod deployment target'

module.exports = (config) =>
  withDangerousMod(config, [
    'ios',
    (config) => {
      const file = path.join(config.modRequest.platformProjectRoot, 'Podfile')
      let podfile = fs.readFileSync(file, 'utf8')
      if (!podfile.includes(MARK)) {
        podfile = podfile.replace(
          /post_install do \|installer\|\n/,
          `post_install do |installer|
    ${MARK}
    installer.pods_project.targets.each do |t|
      t.build_configurations.each { |c| c.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '16.0' }
    end
    witness = Dir.glob(File.join(installer.sandbox.root, 'CircomWitnesscalc/Sources/*/include')).first
    installer.pods_project.targets.select { |t| %w[CircomWitnesscalc react-native-circom-witnesscalc].include?(t.name) }.each do |t|
      t.build_configurations.each { |c| c.build_settings['HEADER_SEARCH_PATHS'] = ['$(inherited)', witness] }
    end if witness
`
        )
        fs.writeFileSync(file, podfile)
      }
      return config
    }
  ])
