// Bare has no Node builtins. Map them to bare-* modules for the worklet
// bundle, plus `constants`, which snarkjs still imports and Bare leaves out.
const fs = require('fs')
const path = require('path')

const imports = require('../../node_modules/bare-node-runtime/imports.json')
for (const name of ['constants', 'node:constants']) imports[name] = { bare: 'node-constants-shim', default: name }

fs.writeFileSync(path.join(__dirname, '..', 'imports.json'), JSON.stringify(imports, null, 2) + '\n')
