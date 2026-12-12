const estado = document.querySelector('#estado');
const detalle = document.querySelector('#detalle');
const abrir = document.querySelector('#abrir');
const boton = document.querySelector('button');
const etiqueta = boton.querySelector('span');

const textos = {
  inactivo: {
    titulo: 'Sin conexión',
    detalle: 'Abrí Google Fotos, iniciá sesión y conectá la extensión desde esa pestaña.',
    boton: 'Conectar con Codex',
  },
  activo: {
    titulo: 'Conectado con Codex',
    detalle: 'El acceso termina cuando cerrás la pestaña vinculada o desconectás la extensión.',
    boton: 'Desconectar',
  },
  conectando: {
    titulo: 'Conectando…',
    detalle: 'Mantené abierta la pestaña de Google Fotos.',
    boton: 'Conectando…',
  },
  error: {
    titulo: 'Problema de conexión',
    detalle: 'Comprobá que Google Fotos esté abierto y que el puente local esté instalado.',
    boton: 'Conectar con Codex',
  },
};

function mostrar(clave, mensaje) {
  const texto = textos[clave];
  document.body.dataset.estado = clave;
  estado.textContent = texto.titulo;
  detalle.textContent = clave === 'activo' ? texto.detalle : mensaje || texto.detalle;
  abrir.hidden = clave === 'activo' || clave === 'conectando';
  etiqueta.textContent = texto.boton;
  boton.disabled = clave === 'conectando';
}

async function actualizar(accion) {
  try {
    const respuesta = await chrome.runtime.sendMessage({ accion });
    if (!Object.hasOwn(textos, respuesta?.estado)) throw new Error('Estado desconocido');
    mostrar(respuesta.estado, respuesta.mensaje);
    if (respuesta.estado === 'conectando') {
      setTimeout(() => actualizar('consultar'), 800);
    }
  } catch {
    mostrar('error', 'No se pudo verificar el estado. Para cortar el acceso, cerrá la pestaña de Google Fotos.');
  }
}

boton.addEventListener('click', async () => {
  const desconectar = document.body.dataset.estado === 'activo';
  boton.disabled = true;
  etiqueta.textContent = desconectar ? 'Desconectando…' : 'Conectando…';
  await actualizar(desconectar ? 'desconectar' : 'conectar');
  if (!boton.disabled) boton.focus();
});

actualizar('consultar');
