# Google Fotos MCP

Buscá fotos en tu biblioteca y guardá copias locales desde Codex en Windows. Una extensión de Chrome o Edge enlaza la pestaña de Google Fotos que elegís con un servidor MCP local. No necesitás seleccionar cada foto.

**Solo consulta y descarga.** Las herramientas no incluyen edición, eliminación, envío a la papelera, subida ni publicación. El conector es independiente de Google y OpenAI.

## Instalación

Necesitás Windows, Node.js 24 o superior, Codex CLI y un navegador Chromium compatible con extensiones Manifest V3. Descargá el [paquete de la versión](https://github.com/GermanBartoli/google-fotos-mcp/releases/latest) y extraelo en una carpeta permanente. Desde PowerShell en esa carpeta ejecutá lo siguiente.

```powershell
npm ci --ignore-scripts
npm test
npm run build
npm run instalar
codex mcp add google-fotos-mcp -- (Get-Command node.exe).Source (Resolve-Path servidor/mcp.js).Path
codex mcp get google-fotos-mcp
```

1. Abrí `chrome://extensions` o `edge://extensions` y activá el modo desarrollador.
2. Elegí **Cargar extensión sin empaquetar** y seleccioná la subcarpeta `extension`.
3. Abrí [Google Fotos](https://photos.google.com/) con la cuenta deseada. En el menú de extensiones, elegí **Google Fotos MCP → Conectar con Codex**.
4. Iniciá una sesión nueva de Codex. Si el servidor no figura, reiniciá Codex. Probá con «Comprobá la conexión de Google Fotos MCP y buscá fotos de montañas».

Mantené abierta la pestaña. Para cortar el acceso elegí **Desconectar** o cerrá la pestaña. Después de recargarla o cambiar de cuenta, conectá de nuevo. No hace falta dejar una terminal abierta.

## Qué podés pedir

| Herramienta | Uso |
| --- | --- |
| `estado` | Comprueba la conexión sin consultar imágenes. |
| `listar` | Recorre la biblioteca y el archivo desde lo más reciente. |
| `buscar` | Usa el buscador de Google Fotos con texto, fechas o lugares. |
| `albumes` y `album` | Lista álbumes y consulta el contenido de uno de ellos. |
| `siguiente` | Continúa una consulta con el cursor que devolvió. |
| `ver` | Muestra una vista reducida o la portada de un video en Codex. |
| `descargar` | Crea una copia nueva en `%USERPROFILE%\Downloads\Google Fotos MCP` y devuelve su ruta y SHA-256. |

Cada página contiene hasta 50 elementos. Las referencias se renuevan al reconectar y se conservan las últimas 5000. La integración no recorre la papelera ni la carpeta bloqueada. No modifica álbumes compartidos. La disponibilidad de cada elemento depende de la sesión y de Google Fotos.

## Privacidad y límites

- **El permiso de Google no es de solo lectura.** La extensión utiliza tu sesión habitual. La restricción está implementada en el código mediante una lista cerrada de consultas. La [API oficial de Google](https://developers.google.com/photos/support/updates) no ofrece acceso general a tu biblioteca preexistente. Las consultas de la interfaz web pueden cambiar y dejar de funcionar.
- El servidor no recibe cookies, claves de sesión ni enlaces directos de descarga. Los metadatos consultados y las vistas solicitadas llegan al cliente MCP y pueden entrar en el contexto del modelo. Las descargas se guardan en la PC. No compartas las vistas o los archivos si contienen datos privados.
- El conector usa [mensajería nativa de Chrome](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging) y una canalización de Windows con mensajes autenticados y cifrados. No abre un puerto HTTP. Protegé el perfil de Windows y la carpeta de instalación. Un programa que se ejecute con tu usuario y pueda leer la clave local también podría hacer consultas mientras estés conectado.
- Se admite una operación a la vez. Las vistas admiten hasta 2 MiB y las descargas hasta 256 MiB por archivo. La descarga usa el original si Google lo ofrece o la copia disponible. Se comprueban las firmas de JPEG, PNG, GIF, WebP, HEIC, AVIF, MP4, MOV y WebM. No se aceptan rutas externas, nombres remotos ni redirecciones.
- El instalador registra el conector para tu usuario en Chrome y Edge. El manifiesto, el lanzador y la clave local se guardan en `%LOCALAPPDATA%\GermanBartoli\GoogleFotosMCP`. No compartas esa carpeta.

## Solución de problemas

Si la extensión no conecta, revisá que la pestaña activa sea Google Fotos, sin modo incógnito. Si moviste el proyecto, repetí la instalación y el registro en Codex. Ante cambios de sesión, desconectá y volvé a conectar. Si Google limita las solicitudes, esperá antes de reintentar. Si vence una referencia, repetí la búsqueda.

Para desactivar la integración, desconectá el panel, quitá la extensión desde el navegador y ejecutá `codex mcp remove google-fotos-mcp`. Los archivos que hayas descargado se conservan.

## Desarrollo

El código se ejecuta sin empaquetado adicional. `npm test` prueba los contratos, las consultas simuladas, la transferencia y el servidor MCP sin acceder a cuentas reales. `npm run build` valida los archivos, las versiones, los permisos y el identificador de la extensión.

[Licencia MIT](LICENSE) · [Avisos de terceros](THIRD_PARTY_NOTICES.md) · [Portada creada con IA](docs/portada.md)
