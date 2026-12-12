import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { leerFotos } from '../extension/lectura.js';

const foto = ['foto_A', ['https://photos.fife.usercontent.google.com/pw/demo', 3000, 2000],
  1704067200000, 'clave-no-publica', 0, { 146008172: [1] }];
const video = ['video-B', ['https://lh3.googleusercontent.com/pw/demo2'], null, { 76647426: [4] }];
const album = ['album-A', null, { 72930366: [null, 'Córdoba', null, null, null, 'no-compartir'] }];

function envolver(metodo, datos) {
  return ")]}'\n\n123\n" + JSON.stringify([['wrb.fr', metodo, JSON.stringify(datos)]]) + '\n';
}

// Mismo aislamiento que al serializar la función para chrome.scripting.executeScript.
// Las únicas respuestas posibles son locales y todos los valores son inventados.
async function pestana() {
  const pagina = {
    WIZ_global_data: {
      oPEP7c: 'fotos@example.invalid', SNlM0e: 'sesion-ejemplo',
      eptZe: '/_/PhotosUi/', FdrFJe: 'sid-ejemplo', cfb2h: 'version-ejemplo',
    },
  };
  pagina.top = pagina;
  const ubicacion = new URL('https://photos.google.com/');
  const llamadas = [];
  const entorno = {
    respuesta: [[], null],
    llamadas, ubicacion, pagina,
    sesion: pagina.WIZ_global_data,
  };
  const ejecutar = runInNewContext('(' + leerFotos.toString() + ')', {
    window: pagina, location: ubicacion, crypto, TextEncoder, URL, URLSearchParams, AbortSignal,
    async fetch(url, opciones) {
      llamadas.push({ url, opciones });
      if (entorno.interceptar) return entorno.interceptar();
      return new Response(envolver(url.searchParams.get('rpcids'), entorno.respuesta));
    },
  });
  entorno.leer = async pedido => structuredClone(await ejecutar(pedido));
  entorno.cuenta = (await entorno.leer({ accion: 'estado' })).cuenta;
  return entorno;
}

test('estado verifica la cuenta sin consultar la red ni devolver datos privados', async () => {
  const p = await pestana();
  assert.match(p.cuenta, /^[0-9a-f]{64}$/);
  assert.deepEqual(await p.leer({ accion: 'estado' }), { cuenta: p.cuenta, elementos: [], cursor: null });
  assert.equal(p.llamadas.length, 0);
  p.sesion.oPEP7c = 'otra@example.invalid';
  assert.notEqual((await p.leer({ accion: 'estado' })).cuenta, p.cuenta);
  assert.ok((await p.leer({ accion: 'estado', cuenta: p.cuenta })).error);
});

test('las cinco operaciones de lectura fijan método, ruta y estructura completa del cuerpo', async () => {
  const p = await pestana();
  const texto = 'playa &rpcids=cambio "]]], [["otro"';
  for (const [pedido, metodo, argumentos] of [
    [{ accion: 'listar', cursor: 'C' }, 'lcxiM', ['C', null, 50, null, 1, 3]],
    [{ accion: 'buscar', texto }, 'EzkLib', [texto, null, null]],
    [{ accion: 'albumes' }, 'Z5xsfc', [null, null, null, null, 1, null, null, 50, [2], 5]],
    [{ accion: 'album', album: 'album-A', cursor: 'C' }, 'snAcKc', ['album-A', 'C', null, null]],
    [{ accion: 'archivo', id: 'foto_A' }, 'VrseUb', ['foto_A', null, null, null, null]],
  ]) {
    await p.leer({ ...pedido, cuenta: p.cuenta });
    const { url, opciones } = p.llamadas.pop();
    assert.equal(url.origin + url.pathname, 'https://photos.google.com/_/PhotosUi/data/batchexecute');
    assert.deepEqual(url.searchParams.getAll('rpcids'), [metodo]);
    assert.equal(opciones.method, 'POST');
    assert.equal(opciones.mode, 'same-origin');
    assert.equal(opciones.credentials, 'same-origin');
    assert.equal(opciones.redirect, 'error');
    assert.equal(opciones.cache, 'no-store');
    assert.deepEqual(JSON.parse(opciones.body.get('f.req')), [[[metodo, JSON.stringify(argumentos), null, 'generic']]]);
  }
});

test('biblioteca, búsqueda y álbum devuelven solo los campos previstos con paginación', async () => {
  const p = await pestana();
  const { cuenta } = p;
  const elementos = [
    { id: 'foto_A', fecha: '2024-01-01T00:00:00.000Z', video: false, url: foto[1][0], ancho: 3000, alto: 2000 },
    { id: 'video-B', fecha: null, video: true, url: video[1][0] },
  ];
  p.respuesta = [[foto, video], 'siguiente', 'fecha'];
  for (const pedido of [{ accion: 'listar' }, { accion: 'buscar', texto: 'verano' }]) {
    assert.deepEqual(await p.leer({ ...pedido, cuenta }), { cuenta, elementos, cursor: 'siguiente' });
  }
  p.respuesta = [[album], null];
  assert.deepEqual(await p.leer({ accion: 'albumes', cuenta }), {
    cuenta, elementos: [{ id: 'album-A', titulo: 'Córdoba' }], cursor: null,
  });
  p.respuesta = [null, [foto, video], '', []];
  assert.deepEqual(await p.leer({ accion: 'album', cuenta, album: 'album-A' }), { cuenta, elementos, cursor: null });
  p.respuesta = [null, null];
  assert.deepEqual(await p.leer({ accion: 'buscar', cuenta, texto: 'nada' }), { cuenta, elementos: [], cursor: null });
});

test('archivo exige coincidencia de ID y prioriza la URL original o la disponible', async () => {
  const p = await pestana();
  const { cuenta } = p;
  const pedido = { accion: 'archivo', cuenta, id: 'foto_A' };
  const url = 'https://lh3.googleusercontent.com/pw/original=d';
  p.respuesta = [foto, foto[1][0], null, null, null, null, null, url];
  assert.deepEqual(await p.leer(pedido), { cuenta, url });
  p.respuesta = [foto, foto[1][0], { 8: url }];
  assert.deepEqual(await p.leer(pedido), { cuenta, url });
  p.respuesta = [video, video[1][0], { 13: 'miniatura' }];
  assert.ok((await p.leer(pedido)).error);
  assert.deepEqual(await p.leer({ ...pedido, id: 'video-B' }), { cuenta, url: video[1][0] });
});

test('no hay acceso a URLs arbitrarias, credenciales incrustadas ni hosts de apariencia similar', async () => {
  const p = await pestana();
  for (const url of ['http://lh3.googleusercontent.com/pw/demo', 'https://lh3.googleusercontent.com.example.org/img',
    'https://correo@lh3.googleusercontent.com/img', 'https://photos.fife.usercontent.google.com:9090/img',
    'https://lh5.googleusercontent.com/img', 'https://photos.google.com/photo/id',
    'data:image/png;base64,abcd', 'javascript:alert(1)']) {
    p.respuesta = [foto, url];
    assert.ok((await p.leer({ accion: 'archivo', cuenta: p.cuenta, id: 'foto_A' })).error);
    p.respuesta = [[['foto', [url], null]], null];
    assert.equal((await p.leer({ accion: 'listar', cuenta: p.cuenta })).elementos[0].url, '');
  }
});

test('rechaza instrucciones de escritura, argumentos extra y parámetros inválidos antes de hacer solicitudes', async () => {
  const p = await pestana();
  for (const intento of [
    ...['borrar', 'eliminar', 'renombrar', 'subir', 'editar', 'papelera', 'compartir', '__proto__', 'constructor']
      .map(accion => ({ accion })),
    { accion: 'listar', rpcids: 'otra' }, { accion: 'listar', url: 'https://otra.example' },
    { accion: 'listar', cursor: ['X'] }, { accion: 'listar', cursor: 'X'.repeat(8193) },
    { accion: 'album', album: '../ruta' }, { accion: 'archivo', id: 'a&b' },
    { accion: 'buscar', texto: ' ' }, { accion: 'buscar', texto: ['otra'] },
    { accion: 'listar', cuenta: undefined }, { accion: 'listar', cuenta: 'distinta' },
  ]) {
    assert.ok((await p.leer({ cuenta: p.cuenta, ...intento })).error);
  }
  assert.equal(p.llamadas.length, 0);
});

test('la sesión debe corresponder a la pestaña superior y al origen y cuenta autorizados', async () => {
  const p = await pestana();
  const pedido = { accion: 'listar', cuenta: p.cuenta };
  for (const base of ['https://otra.example/_/PhotosUi/', '/_/Otra/', '/_/PhotosUi/?x=1', '/u/2/_/PhotosUi/']) {
    p.sesion.eptZe = base;
    assert.ok((await p.leer({ accion: 'estado' })).error);
  }
  p.sesion.eptZe = '/u/2/_/PhotosUi/';
  p.ubicacion.pathname = '/u/2/photos';
  assert.ok((await p.leer(pedido)).error);
  assert.match((await p.leer({ accion: 'estado' })).cuenta, /^[0-9a-f]{64}$/);
  p.ubicacion.hostname = 'otra.example';
  assert.ok((await p.leer({ accion: 'estado' })).error);
  p.ubicacion.hostname = 'photos.google.com';
  p.pagina.top = {};
  assert.ok((await p.leer({ accion: 'estado' })).error);
  assert.equal(p.llamadas.length, 0);
});

test('descarta resultados si cambia la sesión en vuelo y nunca propaga errores crudos', async () => {
  const p = await pestana();
  const pedido = { accion: 'listar', cuenta: p.cuenta };
  for (const interceptar of [
    () => { throw new Error('sesion-ejemplo'); },
    () => new Response('sesion-ejemplo', { status: 401 }),
    () => new Response('sesion-ejemplo', { status: 429 }),
    () => new Response('sesion-ejemplo', { status: 503 }),
    () => new Response('[sesion-ejemplo'),
    () => new Response(envolver('EzkLib', [[foto], null])),
    () => { p.sesion.oPEP7c = 'otra'; return new Response(envolver('lcxiM', [[foto], null])); },
  ]) {
    p.interceptar = interceptar;
    const resultado = await p.leer(pedido);
    assert.deepEqual(Object.keys(resultado), ['error']);
    assert.doesNotMatch(resultado.error, /sesion-ejemplo|example\.invalid|foto_A|https:/);
  }
});

test('los formatos desconocidos no simulan una página vacía ni reinician la paginación', async () => {
  const p = await pestana();
  for (const datos of [null, [], {}, ['X'], [[null]], [[foto], []], [[foto], 'repetido']]) {
    p.respuesta = datos;
    assert.ok((await p.leer({ accion: 'listar', cuenta: p.cuenta, cursor: 'repetido' })).error);
  }
  p.respuesta = [null, [], null, null];
  assert.ok((await p.leer({ accion: 'album', cuenta: p.cuenta, album: 'A' })).error);
});
