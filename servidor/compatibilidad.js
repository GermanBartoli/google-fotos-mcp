import { readFileSync, writeFileSync } from 'node:fs';

// El cliente stdio del SDK 1.32 y shebang-command 2 usan las exportaciones anteriores.
function adaptar(archivo, anterior, actual) {
  const ruta = new URL('../node_modules/' + archivo, import.meta.url);
  const codigo = readFileSync(ruta, 'utf8');
  if (codigo.includes(actual)) return;
  if (!codigo.includes(anterior)) throw new Error('Revisá la compatibilidad de ' + archivo);
  writeFileSync(ruta, codigo.replace(anterior, actual));
}

adaptar('@modelcontextprotocol/sdk/dist/esm/client/stdio.js',
  "import spawn from 'cross-spawn';", "import { spawn } from 'cross-spawn';");
adaptar('@modelcontextprotocol/sdk/dist/cjs/client/stdio.js',
  '__importDefault(require("cross-spawn"))', '{ default: require("cross-spawn").spawn }');
adaptar('shebang-command/index.js',
  "require('shebang-regex');", "require('shebang-regex').default;");
