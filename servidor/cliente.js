import { connect } from 'node:net';
import { configuracion, sellar, abrir, escuchar } from './canal.js';
import { permitido, maximo, limiteVista, referencia } from '../extension/contrato.js';

const ayuda = 'Abrí Google Fotos y pulsá «Conectar con Codex» en la extensión de esta PC.';
export function solicitar(pedido, signal) {
  if (!permitido(pedido)) throw new Error('Operación no permitida.');
  let config;
  try { config = configuracion(); } catch {
    throw new Error('Ejecutá npm run instalar en la carpeta del MCP.');
  }
  return new Promise((resolve, reject) => {
    const {clave, ruta} = config;
    const socket = connect(ruta);
    const bloques = [];
    let reto, secuencia = 0, bytes = 0, fin = false;
    const cancelar = () => socket.destroy();
    signal?.addEventListener('abort', cancelar, {once: true});
    if (signal?.aborted) cancelar();
    socket.on('error', cancelar);
    socket.on('close', () => {
      signal?.removeEventListener('abort', cancelar);
      if (!fin) reject(new Error(ayuda));
    });
    socket.setTimeout(30000, cancelar);
    escuchar(socket, linea => {
      if (fin) return;
      if (!reto) {
        if (!referencia.test(linea)) return cancelar();
        reto = linea;
        socket.write(sellar(clave, 'pedido:' + reto, pedido) + '\n');
        return;
      }
      const mensaje = abrir(clave, reto + ':' + secuencia++, linea);
      const binario = ['ver', 'descargar'].includes(pedido.accion);
      if (mensaje.bloque) {
        if (!binario) return cancelar();
        const bloque = Buffer.from(mensaje.bloque, 'base64');
        bytes += bloque.length;
        if (bytes > (pedido.accion === 'ver' ? limiteVista : maximo)) return cancelar();
        bloques.push(bloque);
        return;
      }
      fin = true;
      socket.end();
      if (mensaje.error) return reject(new Error(mensaje.error));
      if (binario && (!bytes || bytes !== mensaje.resultado?.bytes)) {
        return reject(new Error('La descarga se interrumpió. Intentá de nuevo.'));
      }
      resolve(binario ? Buffer.concat(bloques, bytes) : mensaje.resultado);
    }, 768 * 1024);
  });
}
