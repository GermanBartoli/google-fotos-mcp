import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { abrir, sellar } from '../servidor/canal.js';
import { formato } from '../servidor/archivos.js';

test('el canal local rechaza manipulación, orden incorrecto, otras claves y repeticiones en otra conexión', () => {
  const clave = randomBytes(32);
  const datos = {accion: 'buscar', texto: 'Montañas'};
  const mensaje = sellar(clave, 'pedido:reto', datos);
  assert.deepEqual(abrir(clave, 'pedido:reto', mensaje), datos);
  assert.notEqual(mensaje, sellar(clave, 'pedido:reto', datos));
  const copia = Buffer.from(mensaje, 'base64');
  copia[14] ^= 1;
  assert.throws(() => abrir(clave, 'pedido:reto', copia.toString('base64')));
  assert.throws(() => abrir(randomBytes(32), 'pedido:reto', mensaje));
  assert.throws(() => abrir(clave, 'pedido:otro', mensaje));
  assert.throws(() => abrir(clave, 'reto:0', mensaje));
});

test('la descarga deriva el tipo del contenido y descarta documentos y ejecutables', () => {
  assert.equal(formato(Buffer.from('ffd8ffe0', 'hex'))[0], 'jpg');
  assert.equal(formato(Buffer.from('89504e470d0a1a0a', 'hex'))[0], 'png');
  assert.equal(formato(Buffer.from('RIFF....WEBP'))[0], 'webp');
  assert.equal(formato(Buffer.from('....ftypheic'))[0], 'heic');
  assert.equal(formato(Buffer.from('....ftypmp42'))[0], 'mp4');
  for (const contenido of ['', 'MZ...', '<!doctype html>', '<svg>', 'PK', 'GIF', 'RIFF....WAVE']) {
    assert.throws(() => formato(Buffer.from(contenido)));
  }
});

test('el cliente MCP enumera ocho herramientas y rechaza cualquier orden ajena al contrato', async t => {
  const cliente = new Client({name: 'pruebas', version: '1.0.0'});
  t.after(() => cliente.close());
  await cliente.connect(new StdioClientTransport({
    command: process.execPath, args: [join(import.meta.dirname, '..', 'servidor', 'mcp.js')],
    env: {LOCALAPPDATA: join(import.meta.dirname, 'sin-configuracion')}
  }));
  const {tools} = await cliente.listTools();
  assert.deepEqual(tools.map(t => t.name).sort(),
    ['album', 'albumes', 'buscar', 'descargar', 'estado', 'listar', 'siguiente', 'ver']);
  assert.ok(tools.every(t => t.annotations.destructiveHint === false));
  assert.deepEqual(tools.filter(t => !t.annotations.readOnlyHint).map(t => t.name), ['descargar']);
  for (const [name, argumentos] of [['eliminar', {}], ['listar', {accion: 'editar'}],
    ['ver', {foto: 'https://ejemplo.invalid/'}], ['descargar', {foto: crypto.randomUUID(), ruta: '../ejemplo'}],
    ['estado', {rpc: 'externa'}], ['buscar', {texto: ''}]]) {
    const fallo = await cliente.callTool({name, arguments: argumentos});
    assert.equal(fallo.isError, true);
    assert.match(fallo.content[0].text, /-32602/);
  }
  const sinInstalar = await cliente.callTool({name: 'estado', arguments: {}});
  assert.equal(sinInstalar.isError, true);
  assert.match(sinInstalar.content[0].text, /instalar/);
});
