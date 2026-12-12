import { permitido, maximo, limiteVista } from './contrato.js';

function validarOrigen(ruta) {
  const url = new URL(ruta);
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash ||
      !['lh3.googleusercontent.com', 'photos.fife.usercontent.google.com'].includes(url.hostname)) {
    throw new Error('Dirección de imagen no admitida.');
  }
  return url.href;
}

function enBase64(bytes) {
  let cadena = '';
  for (let i = 0; i < bytes.length; i += 16384) {
    cadena += String.fromCharCode(...bytes.subarray(i, i + 16384));
  }
  return btoa(cadena);
}

async function transferir(ruta, vista, enviar, signal) {
  const respuesta = await fetch(validarOrigen(ruta), {
    method: 'GET', credentials: 'include', cache: 'no-store', redirect: 'error',
    referrerPolicy: 'no-referrer', signal: AbortSignal.any([signal, AbortSignal.timeout(100000)])
  });
  if (respuesta.status !== 200 || !respuesta.body) throw new Error('Google no entregó el archivo.');
  const limite = vista ? limiteVista : maximo;
  const longitud = Number(respuesta.headers.get('content-length'));
  const excedido = vista ? 'La vista supera los 2 MiB.' : 'El archivo supera los 256 MiB.';
  if (longitud > limite || /^text\//i.test(respuesta.headers.get('content-type') || '')) {
    await respuesta.body.cancel().catch(() => {});
    throw new Error(longitud > limite ? excedido : 'Google no entregó un archivo multimedia.');
  }
  let total = 0;
  const lector = respuesta.body.getReader();
  try {
    for (;;) {
      const {done, value} = await lector.read();
      if (done) break;
      total += value.byteLength;
      if (total > limite) throw new Error(excedido);
      for (let i = 0; i < value.length; i += 192 * 1024) {
        await enviar(enBase64(value.subarray(i, i + 192 * 1024)));
      }
    }
  } finally {
    await lector.cancel().catch(() => {});
  }
  if (!total || (longitud && !respuesta.headers.has('content-encoding') && total !== longitud)) {
    throw new Error('Archivo incompleto.');
  }
  return {bytes: total};
}

// Solo los identificadores efímeros salen de la extensión. Las URL no viajan al modelo.
export function biblioteca(leer, cuenta) {
  const referencias = new Map();
  function guardar(tipo, datos) {
    const clave = crypto.randomUUID();
    if (referencias.size >= 5000) referencias.delete(referencias.keys().next().value);
    referencias.set(clave, {tipo, datos});
    return clave;
  }
  function obtener(tipo, clave) {
    const ref = referencias.get(clave);
    if (ref?.tipo !== tipo) throw new Error('Referencia inválida o vencida. Repetí la consulta.');
    return ref.datos;
  }
  async function consultar(pedido) {
    const resultado = await leer({...pedido, cuenta});
    if (resultado?.error) throw new Error(resultado.error);
    if (!resultado || resultado.cuenta !== cuenta) throw new Error('Cambió la cuenta. Volvé a conectar.');
    return resultado;
  }
  return async (pedido, enviar, signal) => {
    if (!permitido(pedido)) throw new Error('Operación no permitida.');
    const {accion} = pedido;
    if (accion === 'estado') {
      await consultar({accion});
      return {conectado: true};
    }
    if (accion === 'ver' || accion === 'descargar') {
      const foto = obtener('foto', pedido.foto);
      const vista = accion === 'ver';
      let ruta;
      if (vista) {
        await consultar({accion: 'estado'});
        if (!foto.url) throw new Error('No hay vista previa para este elemento.');
        ruta = validarOrigen(foto.url) + '=w800-h800-k-no';
      } else {
        ruta = (await consultar({accion: 'archivo', id: foto.id})).url;
      }
      return transferir(ruta, vista, enviar, signal);
    }

    let filtro = pedido;
    if (accion === 'album') filtro = {accion, album: obtener('album', pedido.album)};
    if (accion === 'siguiente') filtro = obtener('cursor', pedido.cursor);
    let {elementos, cursor} = filtro.pendientes || await consultar(filtro);
    if (filtro.pendientes) await consultar({accion: 'estado'});
    const esAlbum = filtro.accion === 'albumes';
    const pagina = elementos.slice(0, 50).map(item => esAlbum
      ? {album: guardar('album', item.id), titulo: String(item.titulo).slice(0, 256)}
      : {foto: guardar('foto', {id: item.id, url: item.url}), fecha: item.fecha,
          video: item.video, ancho: item.ancho, alto: item.alto});
    const {pendientes, ...base} = filtro;
    const siguiente = elementos.length > 50
      ? {...base, pendientes: {elementos: elementos.slice(50), cursor}}
      : cursor && cursor !== base.cursor ? {...base, cursor} : null;
    return {elementos: pagina, cursor: siguiente ? guardar('cursor', siguiente) : null};
  };
}
