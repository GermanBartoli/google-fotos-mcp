// La extensión y el proceso nativo comparten la misma lista cerrada.
export const operaciones = Object.freeze({
  estado: [], listar: [], buscar: ['texto'], albumes: [],
  album: ['album'], siguiente: ['cursor'], ver: ['foto'], descargar: ['foto']
});
export const maximo = 256 * 1024 * 1024;
export const limiteVista = 2 * 1024 * 1024;
export const referencia = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const consulta = /^[^\p{Cc}\p{Cf}]{1,160}$/u;

export function permitido(pedido) {
  if (!pedido || typeof pedido !== 'object' || Array.isArray(pedido) ||
      !Object.hasOwn(pedido, 'accion') || typeof pedido.accion !== 'string' ||
      !Object.hasOwn(operaciones, pedido.accion)) return false;
  const campos = operaciones[pedido.accion];
  return Object.keys(pedido).length === campos.length + 1 && campos.every(campo => {
    const valor = pedido[campo];
    return Object.hasOwn(pedido, campo) && typeof valor === 'string' &&
      (campo === 'texto' ? consulta.test(valor) && !!valor.trim() : referencia.test(valor));
  });
}
