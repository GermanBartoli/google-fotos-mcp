import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';
import { configuracion, origen, sellar, abrir, escuchar } from './canal.js';
import { permitido } from '../extension/contrato.js';

if (process.argv[2] !== origen) process.exit(1);
const {clave, ruta} = configuracion();
let tarea;

function alNavegador(datos) {
  const cuerpo = Buffer.from(JSON.stringify(datos));
  const inicio = Buffer.alloc(4);
  inicio.writeUInt32LE(cuerpo.length);
  process.stdout.write(Buffer.concat([inicio, cuerpo]));
}

const servidor = createServer(socket => {
  const reto = randomUUID();
  let secuencia = 0;
  let usado = false;
  socket.on('error', () => socket.destroy());
  socket.setTimeout(5000, () => socket.destroy());
  socket.write(reto + '\n');
  const responder = datos => sellar(clave, reto + ':' + secuencia++, datos) + '\n';
  escuchar(socket, linea => {
    const pedido = abrir(clave, 'pedido:' + reto, linea);
    if (usado || !permitido(pedido)) return socket.destroy();
    usado = true;
    if (tarea) return socket.end(responder({error: 'Hay otra consulta en curso. Reintentá en unos segundos.'}));
    socket.setTimeout(32000);
    const id = randomUUID();
    tarea = {socket, id, responder};
    socket.on('close', () => {
      // Drenar la transferencia si el cliente se retiró antes de tiempo.
      if (tarea?.id === id) tarea.cancelada = true;
    });
    alNavegador({id, pedido});
  }, 4096);
});
servidor.on('error', () => process.exit(1));
servidor.listen(ruta, () => alNavegador({listo: true}));

function desdeNavegador(mensaje) {
  if (!tarea || tarea.id !== mensaje.id) return;
  const {socket, id, responder, cancelada} = tarea;
  if (typeof mensaje.bloque === 'string') {
    const confirmar = () => alNavegador({id, confirmacion: true, cancelar: !!tarea?.cancelada});
    if (cancelada) confirmar();
    else socket.write(responder({bloque: mensaje.bloque}), confirmar);
  } else {
    tarea = undefined;
    if (!cancelada) socket.end(responder({resultado: mensaje.resultado, error: mensaje.error}));
  }
}

let resto = Buffer.alloc(0);
process.stdin.on('data', bloque => {
  resto = Buffer.concat([resto, bloque]);
  while (resto.length >= 4) {
    const largo = resto.readUInt32LE(0);
    if (!largo || largo > 512 * 1024) process.exit(1);
    if (resto.length < largo + 4) break;
    desdeNavegador(JSON.parse(resto.toString('utf8', 4, largo + 4)));
    resto = resto.subarray(largo + 4);
  }
});
process.stdin.on('end', () => process.exit(0));
process.stdout.on('error', () => process.exit(1));
