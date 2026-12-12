import { leerFotos } from './lectura.js';
import { biblioteca } from './biblioteca.js';

let sesion;
let ultimoError = '';
const estado = () => ({
  estado: sesion?.estado ?? (ultimoError ? 'error' : 'inactivo'),
  mensaje: ultimoError
});

function cerrar(mensaje = '') {
  const anterior = sesion;
  sesion = undefined;
  ultimoError = mensaje;
  anterior?.control.abort();
  anterior?.puerto?.disconnect();
  chrome.action.setBadgeText({text: ''});
}

function intercambio(actual, mensaje) {
  const {puerto, control} = actual;
  if (mensaje?.confirmacion && actual.id === mensaje.id) {
    actual.confirmar?.(mensaje.cancelar);
    return;
  }
  if (actual.id || !mensaje?.id) return;
  actual.id = mensaje.id;
  const enviar = bloque => new Promise((resolve, reject) => {
    const cancelar = () => reject(new Error('Transferencia interrumpida.'));
    control.signal.throwIfAborted();
    control.signal.addEventListener('abort', cancelar, {once: true});
    actual.confirmar = interrumpir => {
      control.signal.removeEventListener('abort', cancelar);
      actual.confirmar = null;
      if (interrumpir) cancelar();
      else resolve();
    };
    puerto.postMessage({id: mensaje.id, bloque});
  });
  actual.ejecutar(mensaje.pedido, enviar, control.signal)
    .then(resultado => ({resultado}), error => ({
      error: error.message?.startsWith('Failed') || !(error instanceof Error) || error instanceof DOMException
        ? 'No se pudo completar la lectura en Google Fotos.' : error.message
    }))
    .then(respuesta => {
      actual.id = null;
      if (sesion === actual) puerto.postMessage({id: mensaje.id, ...respuesta});
    }).catch(() => {
      if (sesion === actual) cerrar('Conexión interrumpida.');
    });
}

async function conectar() {
  if (sesion) return;
  ultimoError = '';
  const actual = {estado: 'conectando', control: new AbortController()};
  sesion = actual;
  try {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    if (!tab?.url?.startsWith('https://photos.google.com/') || tab.incognito) {
      throw new Error('Abrí Google Fotos en una pestaña normal y conectá desde ahí.');
    }
    actual.tabId = tab.id;
    async function leer(pedido) {
      actual.control.signal.throwIfAborted();
      const target = actual.documento
        ? {tabId: tab.id, documentIds: [actual.documento]} : {tabId: tab.id, frameIds: [0]};
      const [salida] = await chrome.scripting.executeScript({
        target, world: 'MAIN', func: leerFotos, args: [pedido]
      }).catch(() => []);
      if (!salida?.documentId || !salida.result) throw new Error('Volvé a abrir Google Fotos y conectá otra vez.');
      actual.documento = salida.documentId;
      actual.control.signal.throwIfAborted();
      return salida.result;
    }
    const inicio = await leer({accion: 'estado'});
    if (!inicio.cuenta) throw new Error(inicio.error || 'Iniciá sesión en Google Fotos.');
    actual.ejecutar = biblioteca(leer, inicio.cuenta);
    const puerto = chrome.runtime.connectNative('com.germanbartoli.fotos');
    actual.puerto = puerto;
    puerto.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      if (sesion === actual) cerrar('No se pudo mantener el enlace. Revisá la instalación local y cerrá otras conexiones.');
    });
    await new Promise((resolve, reject) => {
      const espera = setTimeout(() => reject(new Error('El conector local no respondió.')), 6000);
      actual.control.signal.addEventListener('abort', () => {
        clearTimeout(espera);
        reject(new Error('Desconectado.'));
      }, {once: true});
      puerto.onMessage.addListener(mensaje => {
        if (mensaje.listo === true) {
          clearTimeout(espera);
          resolve();
        } else if (sesion === actual) intercambio(actual, mensaje);
      });
    });
    if (sesion !== actual) return;
    actual.estado = 'activo';
    chrome.action.setBadgeBackgroundColor({color: '#126754'});
    chrome.action.setBadgeText({text: 'ON'});
  } catch (error) {
    if (sesion === actual) cerrar(error.message);
  }
}

chrome.runtime.onMessage.addListener((pedido, origen, responder) => {
  if (origen.id !== chrome.runtime.id || origen.url !== chrome.runtime.getURL('panel.html')) return;
  if (pedido.accion === 'conectar') {
    conectar().then(() => responder(estado()));
    return true;
  }
  if (pedido.accion === 'desconectar') cerrar();
  responder(estado());
});

chrome.tabs.onRemoved.addListener(id => {
  if (id === sesion?.tabId) cerrar();
});
chrome.tabs.onUpdated.addListener((id, cambios) => {
  if (id === sesion?.tabId && cambios.status === 'loading') cerrar('La pestaña se recargó. Volvé a conectar.');
});
