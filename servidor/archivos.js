import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';

export const carpeta = join(homedir(), 'Downloads', 'Google Fotos MCP');

// Ignorar el nombre remoto y validar la firma antes de escribir cualquier archivo.
export function formato(datos) {
  const cabecera = datos.subarray(0, 32);
  const codigo = cabecera.toString('hex');
  const texto = cabecera.toString('latin1');
  if (codigo.startsWith('ffd8ff')) return ['jpg', 'image/jpeg'];
  if (codigo.startsWith('89504e470d0a1a0a')) return ['png', 'image/png'];
  if (/^GIF8[79]a/.test(texto)) return ['gif', 'image/gif'];
  if (texto.startsWith('RIFF') && texto.slice(8, 12) === 'WEBP') return ['webp', 'image/webp'];
  if (texto.slice(4, 8) === 'ftyp') {
    const marca = texto.slice(8, 12);
    if (/^(heic|heix|hevc|hevx|mif1|msf1)$/.test(marca)) return ['heic', 'image/heic'];
    if (/^avi[fs]$/.test(marca)) return ['avif', 'image/avif'];
    if (marca === 'qt  ') return ['mov', 'video/quicktime'];
    if (/^(mp4[12]|isom|iso[2-9]|avc1|M4V |dash)$/.test(marca)) return ['mp4', 'video/mp4'];
  }
  if (codigo.startsWith('1a45dfa3') && texto.includes('webm')) return ['webm', 'video/webm'];
  throw new Error('El archivo no tiene un formato multimedia reconocido.');
}

export async function guardar(datos) {
  const [extension, tipo] = formato(datos);
  await mkdir(carpeta, {recursive: true});
  const ruta = join(carpeta, 'fotos-' + randomUUID() + '.' + extension);
  await writeFile(ruta, datos, {flag: 'wx', mode: 0o600});
  return {ruta, tipo, bytes: datos.length, sha256: createHash('sha256').update(datos).digest('hex')};
}
