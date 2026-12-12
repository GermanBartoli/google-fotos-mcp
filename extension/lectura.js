// Chrome serializa esta función para ejecutarla en la pestaña de Google Fotos.
// Todo lo relativo a la sesión se lee y se usa dentro de la misma invocación.
// Protocolo de lectura basado en GalleryPRO y Google Photos Toolkit (MIT).
export async function leerFotos(pedido) {
  const origen = 'https://photos.google.com';
  const invalido = { error: 'Solicitud de lectura no válida.' };
  const desconectado = { error: 'Abrí Google Fotos con tu cuenta y volvé a conectar la extensión.' };
  const respuestaInvalida = { error: 'Google Fotos no devolvió los datos esperados. Recargá la pestaña.' };

  function sesion() {
    const datos = window.WIZ_global_data;
    if (location.origin !== origen || !datos || window !== window.top) return null;
    const { oPEP7c, eptZe, SNlM0e, FdrFJe, cfb2h } = datos;
    if (![oPEP7c, eptZe, SNlM0e, FdrFJe, cfb2h].every(valor => typeof valor === 'string' && valor)) return null;
    // Aceptar solo la ruta de la aplicación con el índice de la cuenta de esta pestaña.
    const prefijo = location.pathname.match(/^\/u\/\d+(?=\/|$)/)?.[0] || '';
    const base = new URL(eptZe, origen);
    const rutas = ['/_/PhotosUi/', prefijo + '/_/PhotosUi/', '/_/PhotosUi' + prefijo + '/'];
    if (!rutas.some(ruta => base.href === origen + ruta)) return null;
    return {
      identidad: JSON.stringify([oPEP7c, prefijo, base.pathname]),
      destino: new URL('data/batchexecute', base),
      ruta: prefijo + '/', SNlM0e, FdrFJe, cfb2h,
    };
  }

  function identificador(valor) {
    return typeof valor === 'string' && /^[a-zA-Z0-9_-]{1,256}$/.test(valor);
  }

  function cursorValido(valor) {
    return valor == null || (typeof valor === 'string' && valor.length <= 8192 && !/[\x00-\x1f]/.test(valor));
  }

  function urlImagen(valor) {
    if (typeof valor !== 'string' || valor.length > 16384) return '';
    try {
      const url = new URL(valor);
      if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash) return '';
      if (url.hostname !== 'photos.fife.usercontent.google.com' && url.hostname !== 'lh3.googleusercontent.com') return '';
      return url.pathname.length > 1 ? url.href : '';
    } catch {
      return '';
    }
  }

  function extraer(texto, metodo) {
    for (const linea of texto.split('\n')) {
      if (!linea.startsWith('[')) continue;
      const registros = JSON.parse(linea);
      if (!Array.isArray(registros)) continue;
      const registro = registros.find(fila => fila?.[0] === 'wrb.fr' && fila[1] === metodo);
      if (registro) return typeof registro[2] === 'string' ? JSON.parse(registro[2]) : null;
    }
    return null;
  }

  function elemento(fila) {
    if (!Array.isArray(fila) || !identificador(fila[0])) return null;
    const id = fila[0];
    if (pedido.accion === 'albumes') {
      const album = fila.at(-1)?.['72930366'];
      if (!Array.isArray(album)) return null;
      return { id, titulo: typeof album[1] === 'string' ? album[1].slice(0, 512) : 'Álbum' };
    }
    if (!Array.isArray(fila[1])) return null;
    const [base, ancho, alto] = fila[1];
    const fecha = typeof fila[2] === 'number' ? new Date(fila[2]).toJSON() : null;
    const resultado = { id, fecha, video: fila.at(-1)?.['76647426'] != null, url: urlImagen(base) };
    if (Number.isSafeInteger(ancho) && ancho > 0) resultado.ancho = ancho;
    if (Number.isSafeInteger(alto) && alto > 0) resultado.alto = alto;
    return resultado;
  }

  try {
    if (!pedido || typeof pedido !== 'object' || Array.isArray(pedido)) return invalido;
    const { accion, cursor = null, texto, album, id } = pedido;
    const campos = ['accion', 'cuenta'];
    if (['listar', 'buscar', 'albumes', 'album'].includes(accion)) campos.push('cursor');
    if (accion === 'buscar') campos.push('texto');
    if (accion === 'album') campos.push('album');
    if (accion === 'archivo') campos.push('id');
    if (Object.keys(pedido).some(clave => !campos.includes(clave)) || !cursorValido(cursor)) return invalido;

    // Lista cerrada de consultas. Ningún parámetro externo elige la RPC ni su destino.
    let metodo, argumentos;
    switch (accion) {
      case 'estado':
        break;
      case 'listar':
        metodo = 'lcxiM';
        argumentos = [cursor, null, 50, null, 1, 3]; // Biblioteca y archivo.
        break;
      case 'buscar':
        if (typeof texto !== 'string' || !texto.trim() || !/^[^\p{Cc}\p{Cf}]{1,160}$/u.test(texto)) return invalido;
        metodo = 'EzkLib';
        argumentos = [texto.trim(), null, cursor];
        break;
      case 'albumes':
        metodo = 'Z5xsfc';
        argumentos = [cursor, null, null, null, 1, null, null, 50, [2], 5];
        break;
      case 'album':
        if (!identificador(album)) return invalido;
        metodo = 'snAcKc';
        argumentos = [album, cursor, null, null];
        break;
      case 'archivo':
        if (!identificador(id)) return invalido;
        metodo = 'VrseUb';
        argumentos = [id, null, null, null, null];
        break;
      default:
        return invalido;
    }

    const activa = sesion();
    if (!activa) return desconectado;
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(activa.identidad));
    const cuenta = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
    if (sesion()?.identidad !== activa.identidad) return desconectado;
    if ((accion !== 'estado' || pedido.cuenta !== undefined) && pedido.cuenta !== cuenta) return desconectado;
    if (accion === 'estado') return { cuenta, elementos: [], cursor: null };

    activa.destino.search = new URLSearchParams({
      rpcids: metodo, 'source-path': activa.ruta, 'f.sid': activa.FdrFJe, bl: activa.cfb2h, rt: 'c',
    });
    let cuerpo;
    try {
      const respuesta = await fetch(activa.destino, {
        method: 'POST', mode: 'same-origin', credentials: 'same-origin', redirect: 'error', cache: 'no-store',
        referrerPolicy: 'origin', signal: AbortSignal.timeout(20000),
        body: new URLSearchParams({
          'f.req': JSON.stringify([[[metodo, JSON.stringify(argumentos), null, 'generic']]]),
          at: activa.SNlM0e,
        }),
      });
      if (respuesta.status === 401 || respuesta.status === 403) return desconectado;
      if (respuesta.status === 429) return { error: 'Google Fotos limitó las consultas. Esperá antes de volver a intentar.' };
      if (!respuesta.ok) return { error: 'Google Fotos no pudo completar la consulta.' };
      cuerpo = await respuesta.text();
    } catch {
      return { error: 'No se pudo consultar Google Fotos. Verificá la conexión y la sesión.' };
    }
    if (sesion()?.identidad !== activa.identidad) return desconectado;
    const datos = extraer(cuerpo, metodo);
    if (!Array.isArray(datos)) return respuestaInvalida;
    if (accion === 'archivo') {
      if (datos[0]?.[0] !== id) return respuestaInvalida;
      // Google puede devolver el campo 8 en el objeto final de campos dispersos.
      const url = urlImagen(datos[7] ?? datos.at(-1)?.['8']) || urlImagen(datos[1]);
      return url ? { cuenta, url } : { error: 'Google Fotos no entregó un enlace de descarga válido.' };
    }
    const indice = accion === 'album' ? 1 : 0;
    if (indice && !Array.isArray(datos[3])) return respuestaInvalida;
    const filas = datos[indice];
    const siguiente = datos[indice + 1];
    if (filas !== null && !Array.isArray(filas)) return respuestaInvalida;
    if (!cursorValido(siguiente) || (siguiente && siguiente === cursor)) return respuestaInvalida;
    const elementos = (filas ?? []).map(elemento);
    if (elementos.includes(null)) return respuestaInvalida;
    return { cuenta, elementos, cursor: siguiente || null };
  } catch {
    // Nunca exponer valores de la sesión, enlaces o respuestas crudas en errores.
    return respuestaInvalida;
  }
}
