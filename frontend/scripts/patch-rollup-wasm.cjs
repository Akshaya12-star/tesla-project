const fs = require('node:fs')
const path = require('node:path')

const nativeFile = path.join(__dirname, '..', 'node_modules', 'rollup', 'dist', 'native.js')
if (!fs.existsSync(nativeFile)) process.exit(0)

const wasmPackage = path.join(__dirname, '..', 'node_modules', '@rollup', 'wasm-node', 'dist', 'native.js')
if (!fs.existsSync(wasmPackage)) {
  throw new Error('Rollup WASM package is not installed')
}

fs.writeFileSync(
  nativeFile,
  "module.exports = require('@rollup/wasm-node/dist/native.js')\n",
  'utf8',
)
