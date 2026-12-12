import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, accessSync } from 'node:fs';
import assert from 'node:assert/strict';
import { origen } from './canal.js';
import manifest from '../extension/manifest.json' with {type: 'json'};
import paquete from '../package.json' with {type: 'json'};

for (const carpeta of ['extension', 'servidor', 'tests']) {
  for (const archivo of readdirSync(carpeta).filter(nombre => nombre.endsWith('.js'))) {
    execFileSync(process.execPath, ['--check', carpeta + '/' + archivo]);
  }
}
const id = createHash('sha256').update(Buffer.from(manifest.key, 'base64'))
  .digest('hex').slice(0, 32).replace(/./g, c => 'abcdefghijklmnop'[parseInt(c, 16)]);
assert.equal(origen, 'chrome-extension://' + id + '/');
assert.equal(manifest.version, paquete.version);
assert.deepEqual(manifest.permissions, ['nativeMessaging', 'scripting']);
assert.deepEqual(manifest.host_permissions, [
  'https://photos.google.com/*', 'https://photos.fife.usercontent.google.com/*', 'https://lh3.googleusercontent.com/*'
]);
assert.equal(manifest.externally_connectable, undefined);
for (const archivo of [manifest.action.default_popup, manifest.background.service_worker, 'panel.css', 'panel.js']) {
  accessSync('extension/' + archivo);
}
for (const [lado, archivo] of Object.entries(manifest.icons)) {
  const png = readFileSync('extension/' + archivo);
  assert.equal(png.readUInt32BE(16), Number(lado));
  assert.equal(png.readUInt32BE(20), Number(lado));
}
console.log('Extensión y servidor verificados · ' + paquete.version);
