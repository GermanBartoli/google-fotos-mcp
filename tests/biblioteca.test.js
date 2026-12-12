import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { biblioteca } from '../extension/biblioteca.js';
import { permitido, referencia, limiteVista, maximo } from '../extension/contrato.js';

const cuenta = 'cuenta-ficticia';
const miniatura = 'https://photos.fife.usercontent.google.com/pw/ejemplo';
const archivo = 'https://lh3.googleusercontent.com/pw/archivo=d';
const foto = { id: 'foto-interna', url: miniatura, video: false, fecha: null, ancho: 800, alto: 400 };
const album = { id: 'album-interno', titulo: 'Paisajes' };
const lista = (cantidad, desde = 0) => Array.from({ length: cantidad }, (_, i) => ({
  ...foto, id: 'interna-' + (desde + i), ancho: 800 + desde + i,
}));

// Ninguna prueba tiene acceso a la red, tampoco si se rompe una validación.
beforeEach(t => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('Solicitud externa inesperada.'));
});

function preparar(resolver) {
  const consultas = [];
  const ejecutar = biblioteca(async pedido => {
    consultas.push(pedido);
    assert.equal(pedido.cuenta, cuenta);
    return { cuenta, elementos: [], cursor: null, ...resolver(pedido) };
  }, cuenta);
  return { consultas, ejecutar };
}

async function prepararArchivo(url = miniatura, destino = archivo) {
  const entorno = preparar(pedido => pedido.accion === 'archivo'
    ? { url: destino } : { elementos: [{ ...foto, url }] });
  const resultado = await entorno.ejecutar({ accion: 'listar' });
  const bloques = [];
  const recibir = bloque => bloques.push(Buffer.from(bloque, 'base64'));
  const control = new AbortController();
  return {
    ...entorno, bloques, control,
    transferir: accion => entorno.ejecutar({ accion, foto: resultado.elementos[0].foto }, recibir, control.signal),
  };
}

test('el contrato admite únicamente operaciones y parámetros de lectura conocidos', async () => {
  const { ejecutar, consultas } = preparar(() => ({}));
  const clave = crypto.randomUUID();
  for (const pedido of [
    { accion: 'estado' }, { accion: 'listar' }, { accion: 'buscar', texto: 'Córdoba 2024' },
    { accion: 'albumes' }, { accion: 'album', album: clave }, { accion: 'siguiente', cursor: clave },
    { accion: 'ver', foto: clave }, { accion: 'descargar', foto: clave },
  ]) {
    assert.equal(permitido(pedido), true);
    assert.equal(permitido({ ...pedido, metodo: 'otro' }), false);
  }
  for (const pedido of [
    null, undefined, [], {}, 'listar', { accion: false },
    Object.assign(Object.create({ accion: 'listar' }), { adicional: 1 }),
    Object.assign([], { accion: 'listar' }),
    ...['borrar', 'eliminar', 'vaciar', 'papelera', 'editar', 'subir', 'archivo', 'compartir',
      'fetch', 'constructor', '__proto__', 'toString'].map(accion => ({ accion })),
    { accion: 'listar', rpc: 'otro' }, { accion: 'listar', cuenta: 'otra' },
    { accion: 'descargar', foto: clave, destino: '../archivo' }, { accion: 'ver', foto: miniatura },
    { accion: 'buscar', texto: '  ' }, { accion: 'buscar', texto: '\u200b' },
    { accion: 'buscar', texto: 'x'.repeat(161) }, { accion: 'buscar', texto: '\nva' },
    { accion: 'buscar', texto: {} }, { accion: 'siguiente', cursor: ['x'] },
    { accion: 'album', album: album.id }, { accion: 'album', id: clave },
    JSON.parse('{"accion":"listar","__proto__":{"metodo":"otro"}}'),
  ]) {
    assert.equal(permitido(pedido), false);
    await assert.rejects(ejecutar(pedido), /no permitida/);
  }
  assert.equal(consultas.length, 0);
});

test('solo salen referencias efímeras, sin identificadores ni URL de Google', async () => {
  const { ejecutar } = preparar(() => ({ elementos: [foto], cursor: 'página-interna' }));
  assert.deepEqual(await ejecutar({ accion: 'estado' }), { conectado: true });
  const pagina = await ejecutar({ accion: 'listar' });
  const otra = await ejecutar({ accion: 'listar' });
  assert.match(pagina.elementos[0].foto, referencia);
  assert.match(pagina.cursor, referencia);
  assert.notEqual(pagina.elementos[0].foto, otra.elementos[0].foto);
  assert.notEqual(pagina.cursor, otra.cursor);
  assert.doesNotMatch(JSON.stringify(pagina), /interna|ficticia|https:|pw\/|google/);
  assert.deepEqual(pagina.elementos[0], {
    foto: pagina.elementos[0].foto, fecha: null, video: false, ancho: 800, alto: 400,
  });
});

test('las referencias de foto, álbum y cursor no son intercambiables ni reutilizables en otra conexión', async () => {
  const { consultas, ejecutar } = preparar(({ accion }) => ({
    elementos: [accion === 'albumes' ? album : foto], cursor: 'continuar',
  }));
  const { elementos, cursor } = await ejecutar({ accion: 'listar' });
  const fotoId = elementos[0].foto;
  const albumId = (await ejecutar({ accion: 'albumes' })).elementos[0].album;
  for (const pedido of [
    { accion: 'ver', foto: albumId }, { accion: 'descargar', foto: cursor },
    { accion: 'siguiente', cursor: albumId }, { accion: 'album', album: fotoId },
    { accion: 'ver', foto: crypto.randomUUID() },
  ]) {
    await assert.rejects(ejecutar(pedido), /inválida o vencida/);
  }
  assert.equal(consultas.length, 2);
  const otra = preparar(() => ({}));
  await assert.rejects(otra.ejecutar({ accion: 'ver', foto: fotoId }), /inválida o vencida/);
  assert.equal(otra.consultas.length, 0);
});

test('la memoria de referencias vence las más antiguas sin invalidar las recientes', async () => {
  const { ejecutar } = preparar(({ accion }) => accion === 'albumes'
    ? { elementos: Array(50).fill(album) } : { elementos: [foto] });
  const primera = await ejecutar({ accion: 'albumes' });
  let ultima;
  for (let i = 0; i < 100; i++) ultima = await ejecutar({ accion: 'albumes' });
  await assert.rejects(ejecutar({ accion: 'album', album: primera.elementos[0].album }), /vencida/);
  const vigente = await ejecutar({ accion: 'album', album: ultima.elementos[49].album });
  assert.match(vigente.elementos[0].foto, referencia);
});

test('búsqueda divide una página larga, conserva el orden, usa después el cursor remoto y respeta el filtro', async () => {
  const { ejecutar, consultas } = preparar(pedido => {
    if (pedido.accion === 'estado') return {};
    return pedido.cursor ? { elementos: lista(2, 123) } : { elementos: lista(123), cursor: 'continuar' };
  });
  const texto = 'mar de noche';
  let pagina = await ejecutar({ accion: 'buscar', texto });
  const anchos = [];
  for (const tamano of [50, 50, 23, 2]) {
    assert.equal(pagina.elementos.length, tamano);
    anchos.push(...pagina.elementos.map(item => item.ancho));
    if (pagina.cursor) pagina = await ejecutar({ accion: 'siguiente', cursor: pagina.cursor });
  }
  assert.equal(pagina.cursor, null);
  assert.deepEqual(anchos, lista(125).map(item => item.ancho));
  assert.deepEqual(consultas, [
    { accion: 'buscar', texto, cuenta }, { accion: 'estado', cuenta }, { accion: 'estado', cuenta },
    { accion: 'buscar', texto, cursor: 'continuar', cuenta },
  ]);
});

test('la paginación de álbumes resuelve el ID solo al consultar y corta cursores repetidos', async () => {
  const { ejecutar, consultas } = preparar(({ accion }) => accion === 'albumes'
    ? { elementos: [{ ...album, titulo: 'a'.repeat(400) }] }
    : { elementos: [foto], cursor: 'misma-pagina' });
  const listaAlbumes = await ejecutar({ accion: 'albumes' });
  const item = listaAlbumes.elementos[0];
  assert.match(item.album, referencia);
  assert.equal(item.titulo.length, 256);
  assert.doesNotMatch(JSON.stringify(item), /interno/);
  const primera = await ejecutar({ accion: 'album', album: item.album });
  const segunda = await ejecutar({ accion: 'siguiente', cursor: primera.cursor });
  assert.match(segunda.elementos[0].foto, referencia);
  assert.equal(segunda.cursor, null);
  assert.deepEqual(consultas.at(-1), { accion: 'album', album: album.id, cursor: 'misma-pagina', cuenta });
});

test('un cambio de cuenta impide tanto servir páginas en memoria como ver y descargar archivos', async () => {
  const { ejecutar } = preparar(({ accion }) => accion === 'listar'
    ? { elementos: lista(51) } : { cuenta: 'otra' });
  const pagina = await ejecutar({ accion: 'listar' });
  for (const pedido of [
    { accion: 'estado' }, { accion: 'siguiente', cursor: pagina.cursor },
    { accion: 'ver', foto: pagina.elementos[0].foto }, { accion: 'descargar', foto: pagina.elementos[0].foto },
  ]) {
    await assert.rejects(ejecutar(pedido), /Cambió la cuenta/);
  }
  assert.equal(fetch.mock.callCount(), 0);
  const vencida = preparar(() => ({ error: 'Sesión vencida.' }));
  await assert.rejects(vencida.ejecutar({ accion: 'estado' }), /Sesión vencida/);
});

test('descarga y vista previa usan GET sin redirecciones y entregan los bytes por bloques acotados', async () => {
  const contenido = Buffer.alloc(433123, 0xab);
  contenido.set([0xff, 0xd8, 0xff, 0xe0]);
  fetch.mock.mockImplementation(() => new Response(contenido, {
    headers: { 'Content-Type': 'image/jpeg', 'Content-Length': String(contenido.length) },
  }));
  for (const accion of ['ver', 'descargar']) {
    const { transferir, bloques, consultas } = await prepararArchivo();
    assert.deepEqual(await transferir(accion), { bytes: contenido.length });
    assert.ok(bloques.length >= 3 && bloques.every(bloque => bloque.length <= 192 * 1024));
    assert.deepEqual(Buffer.concat(bloques), contenido);
    const [url, opciones] = fetch.mock.calls.at(-1).arguments;
    assert.equal(url, accion === 'ver' ? miniatura + '=w800-h800-k-no' : archivo);
    assert.equal(opciones.method, 'GET');
    assert.equal(opciones.cache, 'no-store');
    assert.equal(opciones.redirect, 'error');
    assert.equal(opciones.referrerPolicy, 'no-referrer');
    assert.deepEqual(consultas.at(-1), accion === 'ver'
      ? { accion: 'estado', cuenta } : { accion: 'archivo', cuenta, id: foto.id });
  }
});

test('ningún enlace externo, URL con credenciales o recurso sin vista previa provoca una petición', async () => {
  for (const url of ['https://lh3.googleusercontent.com.atacante.invalid/x', 'https://lh3.googleusercontent.com:8080/x',
    'https://otro@photos.fife.usercontent.google.com/x', 'http://lh3.googleusercontent.com/x',
    'https://photos.google.com/x', 'https://127.0.0.1/', 'file:///c:/prueba', 'data:image/png;base64,xyz']) {
    const { transferir } = await prepararArchivo(url, url);
    await assert.rejects(transferir('ver'), /no admitida/);
    await assert.rejects(transferir('descargar'), /no admitida/);
  }
  const entorno = await prepararArchivo('');
  await assert.rejects(entorno.transferir('ver'), /No hay vista previa/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('se detectan errores HTTP, archivos vacíos o truncados y límites por cabecera y por flujo', async () => {
  const { transferir } = await prepararArchivo();
  const imagen = longitud => new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
    headers: { 'Content-Type': 'image/jpeg', 'Content-Length': String(longitud) },
  });
  for (const [accion, respuesta, patron] of [
    ['descargar', new Response(null, { status: 403 }), /no entregó/],
    ['ver', new Response(null, { status: 302 }), /no entregó/],
    ['ver', new Response(new Uint8Array(), { headers: { 'Content-Type': 'image/jpeg' } }), /incompleto/],
    ['descargar', imagen(10), /incompleto/],
    ['descargar', imagen(maximo + 1), /256 MiB/],
    ['ver', imagen(limiteVista + 1), /2 MiB/],
    ['ver', new Response(new Uint8Array(limiteVista + 1), { headers: { 'Content-Type': 'image/jpeg' } }), /2 MiB/],
  ]) {
    fetch.mock.mockImplementationOnce(() => respuesta);
    await assert.rejects(transferir(accion), patron);
  }
});

test('la respuesta de inicio de sesión o un archivo excesivo se cancelan antes de enviar datos', async () => {
  const { transferir, bloques } = await prepararArchivo();
  for (const [headers, patron] of [
    [{ 'Content-Type': 'text/html; charset=utf-8' }, /multimedia/],
    [{ 'Content-Type': 'image/png', 'Content-Length': String(maximo + 1) }, /256 MiB/],
  ]) {
    let cancelado = false;
    fetch.mock.mockImplementationOnce(() => new Response(new ReadableStream({
      cancel() { cancelado = true; },
    }), { headers }));
    await assert.rejects(transferir('descargar'), patron);
    assert.equal(cancelado, true);
    assert.equal(bloques.length, 0);
  }
});

test('desconectar interrumpe la solicitud HTTP sin devolver bloques al servidor', async () => {
  const { control, transferir, bloques } = await prepararArchivo();
  fetch.mock.mockImplementationOnce(async (_, { signal }) => {
    control.abort();
    signal.throwIfAborted();
  });
  await assert.rejects(transferir('ver'), { name: 'AbortError' });
  assert.equal(bloques.length, 0);
});
