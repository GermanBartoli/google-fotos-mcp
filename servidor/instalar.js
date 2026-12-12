import { mkdirSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { directorio, archivoClave, configuracion, origen, nombre } from './canal.js';

if (process.platform !== 'win32') throw new Error('Esta instalación requiere Windows.');
const nativo = join(import.meta.dirname, 'nativo.js');
const lanzador = join(directorio, 'abrir.cmd');
const manifiesto = join(directorio, 'conector.json');
if ([nativo, lanzador, process.execPath].some(ruta => /[%!"\r\n]/.test(ruta))) {
  throw new Error('Usá una carpeta sin comillas ni caracteres de expansión de comandos.');
}
mkdirSync(directorio, {recursive: true});
try {
  writeFileSync(archivoClave, randomBytes(32), {flag: 'wx', mode: 0o600});
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
}
configuracion();
writeFileSync(lanzador, '@echo off\r\nchcp 65001 >nul\r\n"' + process.execPath + '" "' + nativo + '" "%~1"\r\n');
writeFileSync(manifiesto, JSON.stringify({
  name: nombre, description: 'Google Fotos MCP para Codex',
  path: lanzador, type: 'stdio', allowed_origins: [origen]
}, null, 2) + '\n');

for (const navegador of ['Google\\Chrome', 'Microsoft\\Edge']) {
  const registro = 'HKCU\\Software\\' + navegador + '\\NativeMessagingHosts\\' + nombre;
  execFileSync(join(process.env.SystemRoot, 'System32', 'reg.exe'),
    ['add', registro, '/ve', '/t', 'REG_SZ', '/d', manifiesto, '/f'], {windowsHide: true});
}
console.log('Conector registrado para este usuario en Chrome y Edge.');
