import test from "node:test";
import assert from "node:assert/strict";
import { biblioteca } from "../extension/biblioteca.js";
import { leerFotos } from "../extension/lectura.js";
import { guardar } from "../servidor/archivos.js";
import { EventEmitter } from "node:events";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("La instalación local inválida no inicia el canal y las líneas llegan por bloques", async (t) => {
  const antes = process.env.LOCALAPPDATA;
  const carpeta = await mkdtemp(join(tmpdir(), "prueba-fotos-"));
  t.after(async () => {
    if (antes === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = antes;
    await rm(carpeta, { recursive: true, force: true });
  });
  process.env.LOCALAPPDATA = carpeta;
  const c = await import("../servidor/canal.js");
  assert.equal(c.directorio, join(carpeta, "GermanBartoli", "GoogleFotosMCP"));
  await mkdir(c.directorio, { recursive: true });
  await writeFile(c.archivoClave, "muestra");
  assert.throws(() => c.configuracion(), /incompleta/);
  await writeFile(c.archivoClave, Buffer.alloc(32, 3));
  assert.ok(c.configuracion().ruta.includes("fotos-mcp-"));
  const datos = [];
  let cierres = 0;
  const simular = () => {
    const s = Object.assign(new EventEmitter(), {
      setEncoding: (e) => assert.equal(e, "ascii"),
      destroy: () => cierres++,
    });
    c.escuchar(s, (x) => datos.push(x), 5);
    return s;
  };
  const socket = simular();
  socket.emit("data", "un");
  socket.emit("data", "o\ndos\n");
  assert.deepEqual(datos, ["uno", "dos"]);
  simular().emit("data", "123456\n");
  simular().emit("data", "abcdef");
  assert.equal(cierres, 2);
  await assert.rejects(() => guardar(Buffer.from("archivo de prueba")), /multimedia/);
});
test("La lectura directa devuelve solo los medios de la cuenta simulada", async (t) => {
  const ventana = {
    WIZ_global_data: {
      oPEP7c: "ejemplo",
      SNlM0e: "prueba",
      eptZe: "/_/PhotosUi/",
      FdrFJe: "demo",
      cfb2h: "demo",
    },
  };
  ventana.top = ventana;
  for (const [k, value] of Object.entries({
    window: ventana,
    location: new URL("https://photos.google.com/"),
  })) {
    const prev = Object.getOwnPropertyDescriptor(globalThis, k);
    Object.defineProperty(globalThis, k, { value, configurable: true });
    t.after(() => {
      if (prev) Object.defineProperty(globalThis, k, prev);
      else delete globalThis[k];
    });
  }
  const url = "https://lh3.googleusercontent.com/pw/prueba";
  let datos = [[["foto", [url, 640, 480], 123]], null];
  t.mock.method(
    globalThis,
    "fetch",
    async (u) =>
      new Response(
        JSON.stringify([["wrb.fr", u.searchParams.get("rpcids"), JSON.stringify(datos)]]),
      ),
  );
  const { cuenta } = await leerFotos({ accion: "estado" });
  assert.equal(cuenta.length, 64);
  const fotos = await leerFotos({ accion: "listar", cuenta });
  assert.equal(fotos.elementos[0].ancho, 640);
  assert.equal(
    (await leerFotos({ accion: "buscar", cuenta, texto: "prueba" })).elementos[0].url,
    url,
  );
  datos = [[["album", { 72930366: [null, "Paisajes"] }]], null];
  assert.equal((await leerFotos({ accion: "albumes", cuenta })).elementos[0].titulo, "Paisajes");
  datos = [null, [], null, []];
  assert.deepEqual((await leerFotos({ accion: "album", cuenta, album: "album" })).elementos, []);
  datos = [["foto"], url];
  assert.equal((await leerFotos({ accion: "archivo", cuenta, id: "foto" })).url, url);
  assert.ok((await leerFotos({ accion: "listar", cuenta: "otra" })).error);
  assert.match((await leerFotos({ accion: "desconocida", cuenta })).error, /válida/);
  const devolver = async (resp) => {
    globalThis.fetch = resp;
    return leerFotos({ accion: "listar", cuenta });
  };
  assert.ok((await devolver(async () => new Response("[]"))).error);
  assert.ok((await devolver(async () => new Response("[incompleto"))).error);
  assert.match(
    (
      await devolver(async () => {
        throw Error("desconectado");
      })
    ).error,
    /conexión/,
  );
});
test("Cancelar una respuesta ya cerrada no reemplaza el error de validación", async (t) => {
  const consultar = biblioteca(
    async () => ({
      cuenta: "demo",
      elementos: [{ id: "ejemplo", url: "https://lh3.googleusercontent.com/pw/demo" }],
    }),
    "demo",
  );
  const foto = (await consultar({ accion: "listar" })).elementos[0].foto;
  const cancel = async () => {
    throw Error("cerrado");
  };
  let tipo = "text/html";
  t.mock.method(globalThis, "fetch", async () => ({
    status: 200,
    headers: new Headers({ "Content-Type": tipo }),
    body: { cancel, getReader: () => ({ cancel, read: async () => ({ done: true }) }) },
  }));
  const ver = () => consultar({ accion: "ver", foto }, () => {}, new AbortController().signal);
  await assert.rejects(ver, /multimedia/);
  tipo = "image/png";
  await assert.rejects(ver, /incompleto/);
});

test("La descarga guarda solo el archivo generado y se conserva su contenido", async () => {
  const bytes = Buffer.from("89504e470d0a1a0a", "hex");
  const { readFile, unlink } = await import("node:fs/promises");
  const resultado = await guardar(bytes);
  try {
    assert.equal(resultado.tipo, "image/png");
    assert.equal(resultado.bytes, bytes.length);
    assert.deepEqual(await readFile(resultado.ruta), bytes);
  } finally {
    await unlink(resultado.ruta);
  }
});
