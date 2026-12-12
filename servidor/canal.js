import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

export const directorio = join(process.env.LOCALAPPDATA || homedir(), 'GermanBartoli', 'GoogleFotosMCP');
export const archivoClave = join(directorio, 'canal.key');
export const origen = 'chrome-extension://likneiddpkodamdegkddfhgolahbahgh/';
export const nombre = 'com.germanbartoli.fotos';

export function configuracion() {
  const clave = readFileSync(archivoClave);
  if (clave.length !== 32) throw new Error('Instalación incompleta.');
  const id = createHash('sha256').update(clave).digest('hex').slice(0, 32);
  return {clave, ruta: '\\\\.\\pipe\\fotos-mcp-' + id};
}

// Cada operación usa un reto nuevo. Autenticar también la dirección y el orden.
export function sellar(clave, contexto, datos) {
  const iv = randomBytes(12);
  const cifrar = createCipheriv('aes-256-gcm', clave, iv);
  cifrar.setAAD(Buffer.from(contexto));
  const cuerpo = cifrar.update(JSON.stringify(datos), 'utf8');
  return Buffer.concat([iv, cuerpo, cifrar.final(), cifrar.getAuthTag()]).toString('base64');
}

export function abrir(clave, contexto, linea) {
  const sobre = Buffer.from(linea, 'base64');
  const descifrar = createDecipheriv('aes-256-gcm', clave, sobre.subarray(0, 12));
  descifrar.setAAD(Buffer.from(contexto));
  descifrar.setAuthTag(sobre.subarray(-16));
  const datos = descifrar.update(sobre.subarray(12, -16));
  return JSON.parse(Buffer.concat([datos, descifrar.final()]).toString('utf8'));
}

export function escuchar(socket, procesar, limite) {
  let pendiente = '';
  socket.setEncoding('ascii');
  socket.on('data', datos => {
    try {
      pendiente += datos;
      let corte;
      while ((corte = pendiente.indexOf('\n')) >= 0) {
        if (corte > limite) throw new Error();
        procesar(pendiente.slice(0, corte));
        pendiente = pendiente.slice(corte + 1);
      }
      if (pendiente.length > limite) throw new Error();
    } catch {
      socket.destroy();
    }
  });
}
