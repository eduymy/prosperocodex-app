# Tasks — SPEC013 Rediseño visual de la web pública

Orden recomendado: de arriba abajo. Se empieza cuando SPEC008 tenga hechas sus T1–T9 (D5). La parte web de SPEC008 (T10–T13) va después de esta spec.

Cada tarea termina con sus tests en verde. Entre paréntesis va el agente que la implementa. El orquestador revisa el diff, mide el JS con el método de SPEC012 cuando la tarea toca la web y pasa un script de navegador sobre lo que cambia antes de marcarla.

## Datos e ingesta (`backend`)
- [ ] **T1 — Columna `documents.image_url`.** Migración nueva, compatible hacia atrás:
  - `image_url text` nullable, con CHECK `image_url is null or image_url like 'https://raw.githubusercontent.com/%'`;
  - `grant select (image_url)` a `anon` y `authenticated`;
  - si la vista o consulta pública de alertas tiene que exponerla, se añade al final de sus columnas.

  Tests pgTAP: el CHECK acepta y rechaza lo que debe, y `anon` lee la columna. *(D9, CA5)*
- [ ] **T2 — Iconos de los catálogos.** `catalogs/parsers.py` y su sync dejan de descartar el icono:
  - ProsperoStore: `icon_url`;
  - Payload Manager: `icons_url` relativo al repo + `icon_key`, resuelto a `raw.githubusercontent.com`.

  Solo se guarda en `documents.image_url` si es `https` en ese host. En cualquier otro caso queda NULL. Tests con fixtures. *(D7, D9, CA5)*

## Web (`frontend`; diseño con `ux-design` cuando el encargo lo pida)
- [ ] **T3 — Base de movimiento y medición.** Instalar `motion` y crear:
  - un proveedor cliente mínimo (`LazyMotion` o el que encaje), que comprueba `prefers-reduced-motion`;
  - componentes de entrada escalonada y hover reutilizables;
  - `experimental.viewTransition` con `<ViewTransition>` en el layout público.

  El HTML del servidor es completo sin JS. Hay que medir la primera carga de `/`, `/buscar` y `/alertas` antes y después, y anotar la tabla aquí. Si se pasa de +40 KB, se para y se consulta. *(D4, D8, RF6, CA6, CA7)*
- [ ] **T4 — Imágenes en cascada.**
  - Lógica pura en `src/lib`: icono del catálogo (`image_url`) → imagen social de GitHub (`opengraph.githubassets.com`, para documentos de un repo) → portada generada.
  - Componente `AppImage` con `next/image`, dimensiones fijas y `alt`. Si la imagen falla, muestra la portada generada.
  - Portada generada en CSS o SVG: degradado de la categoría, su icono y el nombre.
  - `remotePatterns` cerrados a `i.ytimg.com`, `opengraph.githubassets.com` y `raw.githubusercontent.com`.

  Tests vitest de la cascada. *(D3, RF7, CA4)*
- [ ] **T5 — Cabecera y `/ranking`.**
  - La cabecera enlaza Inicio, Buscar, Alertas, Ranking, Radar y Estado, también en el cajón móvil.
  - `/ranking` lleva el ranking completo que hoy está en la portada: filtros en la URL (`?categoria=`), sparklines en diferido, imagen por app (T4) y la explicación del score con los pesos de la BD. *(D2, RF2, CA1, CA2)*
- [ ] **T6 — `/firmware` (Radar).** Selector de firmware (formulario GET), último firmware publicado por Sony, resumen visual de la matriz (cuántas apps verificadas por rango) y enlaces a `/firmware/[version]`. *(D2, RF3, CA2)*
- [ ] **T7 — Portada nueva.**
  - Hero con la frase de valor, el buscador y un fondo animado que se puede pausar.
  - Cuatro tarjetas de sección con adelanto: Buscar con ejemplos, 3 alertas, top 3 y selector de firmware.
  - Bloque "Qué ofrece Prospero Codex", con hueco para la futura guía (D6), y el pie.
  - La portada no repite el ranking completo ni la lista de alertas. *(D1, RF1, CA1)*
- [ ] **T8 — Bento de alertas.** Cada tarjeta lleva imagen: miniatura en los vídeos y cascada de T4 en las apps. El tamaño y la altura dependen de la imagen y la importancia, para que no queden cajas vacías. Los badges, la fuente, la fecha y el firmware no cambian. *(RF5, CA4)*
- [ ] **T9 — `/buscar`.**
  - Iconos de marca de GitHub y YouTube (SVG de Simple Icons, CC0) y un acento de color por fuente con buen contraste.
  - Miniatura en los resultados de vídeo.
  - Los fragmentos del mismo documento, agrupados en una tarjeta, ordenada por su mejor fragmento.
  - El contrato de `/api/search` no cambia, y el formulario GET nativo se mantiene. *(RF4, CA3)*
- [ ] **T10 — Movimiento aplicado.** Aparición escalonada en tarjetas y listas, contadores animados en las cifras, sparklines y barras de score que se dibujan al entrar, hover con elevación y transiciones entre páginas. Con movimiento reducido, solo fundidos y sin parallax. Se repite la medición de T3. *(D4, RF6, CA6, CA7)*
- [ ] **T11 — Pasada de diseño** (`ux-design`). Con `scripts/browser.mjs` sobre todas las páginas públicas, en claro y oscuro, a 375, 768 y 1366 px. Se revisan contraste (también el de los acentos por fuente), foco, teclado, CLS, movimiento reducido y JS desactivado. *(CA6, CA8)*

## Cierre
- [ ] **T12 — Skills** (orquestador). `ui-design-system`: Motion, View Transitions, `AppImage` y la cascada, `remotePatterns`, movimiento reducido y el presupuesto de +40 KB. `data-visualization`: gráficos que se dibujan al entrar. Comprobar que la idea de la guía sigue en `docs/README.md`. *(CA10)*
- [ ] **T13 — Verificación local** (orquestador). En verde: pgTAP, ruff, pytest, lint, typecheck, vitest y build. Con `next build` + `next start` y datos reales de la BD local:
  - 200 en `/`, `/buscar`, `/alertas`, `/ranking`, `/firmware` y `/firmware/13.60`;
  - 404 en las rutas que no existen;
  - las imágenes remotas cargan;
  - la medición final de JS. *(CA1–CA4, CA7)*
- [ ] **T14 — Despliegue en dos pasos** (orquestador y usuario):
  1. Migración y workers → CI → `migrate` (lo aprueba el usuario) → `ingest-alerts` rellena `image_url`.
  2. Web → Vercel → comprobar en producción las páginas y las imágenes. *(CA9)*

## Cobertura de criterios
| CA | Tareas |
|---|---|
| CA1 | T5, T7, T13 |
| CA2 | T5, T6, T13 |
| CA3 | T9, T13 |
| CA4 | T4, T8, T13 |
| CA5 | T1, T2 |
| CA6 | T3, T10, T11 |
| CA7 | T3, T10, T13 |
| CA8 | T11 |
| CA9 | T14 |
| CA10 | T12 |
