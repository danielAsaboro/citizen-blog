// The Semaphore circuit ships as asset files: the zkey and witness graph for
// the native prover, and the wasm for the WebView fallback.
const { getDefaultConfig } = require('expo/metro-config')

const config = getDefaultConfig(__dirname)
config.resolver.sourceExts = config.resolver.sourceExts.filter((ext) => ext !== 'wasm')
config.resolver.assetExts.push('wasm', 'zkey', 'wcd')

module.exports = config
