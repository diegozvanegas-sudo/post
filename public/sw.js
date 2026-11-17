// Permite abrir la pantalla de caja sin conexión. Solo guarda esa página y los archivos públicos
// de la aplicación. Las ventas y los productos viven en IndexedDB, y las rutas /api nunca se guardan.

const PAGINAS = "pos-paginas-v1";
const ESTATICOS = "pos-estaticos-v1";
const RUTA_CAJA = "/caja";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((nombres) => Promise.all(nombres.filter((n) => n !== PAGINAS && n !== ESTATICOS).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

// Los archivos que la página cargó antes de que este trabajador tomara el control.
self.addEventListener("message", (evento) => {
  if (evento.data?.tipo !== "guardar") return;
  evento.waitUntil(
    caches.open(ESTATICOS).then(async (cache) => {
      const propios = evento.data.recursos.filter((r) => new URL(r).origin === self.location.origin);
      await Promise.allSettled(propios.map((r) => cache.add(r)));
      const pagina = await fetch(RUTA_CAJA, { credentials: "same-origin" });
      if (pagina.ok && !pagina.redirected) await (await caches.open(PAGINAS)).put(RUTA_CAJA, pagina);
    }),
  );
});

self.addEventListener("fetch", (evento) => {
  const { request } = evento;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/")) {
    evento.respondWith(
      caches.match(request).then(
        (guardada) =>
          guardada ??
          fetch(request).then(async (respuesta) => {
            if (respuesta.ok) await (await caches.open(ESTATICOS)).put(request, respuesta.clone());
            return respuesta;
          }),
      ),
    );
    return;
  }

  if (request.mode === "navigate" && url.pathname === RUTA_CAJA) {
    evento.respondWith(
      fetch(request)
        .then(async (respuesta) => {
          // Una redirección significa que no hay sesión: la copia guardada ya no aplica.
          if (respuesta.redirected) await caches.delete(PAGINAS);
          // Solo la caja normal: un cambio (/caja?cambio=) depende de una venta y requiere conexión.
          else if (respuesta.ok && !url.search) await (await caches.open(PAGINAS)).put(RUTA_CAJA, respuesta.clone());
          return respuesta;
        })
        .catch(async () => (await caches.match(RUTA_CAJA)) ?? Response.error()),
    );
  }
});
