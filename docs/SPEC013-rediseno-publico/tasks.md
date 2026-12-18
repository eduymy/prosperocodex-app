# Tasks — SPEC013 Rediseño visual de la web pública

Orden recomendado: de arriba abajo. Se empieza cuando SPEC008 tenga hechas sus T1–T9 (D5). La parte web de SPEC008 (T10–T13) va después de esta spec.

Cada tarea termina con sus tests en verde. Entre paréntesis va el agente que la implementa. El orquestador revisa el diff, mide el JS con el método de SPEC012 cuando la tarea toca la web y pasa un script de navegador sobre lo que cambia antes de marcarla.

## Datos e ingesta (`backend`)
- [x] **T1 — Columna `catalog_apps.image_url`.** Migración nueva, compatible hacia atrás:
  - `image_url text` nullable, con CHECK `image_url is null or image_url like 'https://raw.githubusercontent.com/%'`;
  - `grant select (image_url)` a `anon` y `authenticated`;
  - la vista `active_alerts` la expone al final de sus columnas, con un `left join catalog_apps` por `catalog_app_id`.

  Tests pgTAP: el CHECK acepta y rechaza lo que debe, y `anon` lee la columna. *(D9, CA5)*
- [x] **T2 — Iconos de los catálogos.** `catalogs/parsers.py` y su sync dejan de descartar el icono:
  - ProsperoStore: `icon_url`;
  - Payload Manager: `icons_url` relativo al repo + `icon_key`, resuelto a `raw.githubusercontent.com`.

  Solo se guarda en `catalog_apps.image_url`, en el mismo upsert, si es `https` en ese host. En cualquier otro caso queda NULL. Tests con fixtures. *(D7, D9, CA5)*

## Web (`frontend`; diseño con `ux-design` cuando el encargo lo pida)
- [x] **T3 — Base de movimiento y medición.** Instalar `motion` y crear:
  - un proveedor cliente mínimo (`LazyMotion` o el que encaje), que comprueba `prefers-reduced-motion`;
  - componentes de entrada escalonada y hover reutilizables;
  - `experimental.viewTransition` con `<ViewTransition>` en el layout público.

  El HTML del servidor es completo sin JS. Hay que medir la primera carga de `/`, `/buscar` y `/alertas` antes y después, y anotar la tabla aquí. Si se pasa de +40 KB, se para y se consulta. *(D4, D8, RF6, CA6, CA7)*
- [x] **T4 — Imágenes en cascada.**
  - Lógica pura en `src/lib`: icono del catálogo (`active_alerts.image_url`) → imagen social de GitHub (`opengraph.githubassets.com`, para documentos de un repo) → portada generada.
  - Componente `AppImage` con `next/image`, dimensiones fijas y `alt`. Si la imagen falla, muestra la portada generada.
  - Portada generada en CSS o SVG: degradado de la categoría, su icono y el nombre.
  - `remotePatterns` cerrados a `i.ytimg.com`, `opengraph.githubassets.com` y `raw.githubusercontent.com`.

  Tests vitest de la cascada. *(D3, RF7, CA4)*
- [x] **T5 — Cabecera y `/ranking`.**
  - La cabecera enlaza Inicio, Buscar, Alertas, Ranking, Radar y Estado, también en el cajón móvil.
  - `/ranking` lleva el ranking completo que hoy está en la portada: filtros en la URL (`?categoria=`), sparklines en diferido, imagen por app (T4) y la explicación del score con los pesos de la BD. *(D2, RF2, CA1, CA2)*
- [x] **T6 — `/firmware` (Radar).** Selector de firmware (formulario GET), último firmware publicado por Sony, resumen visual de la matriz (cuántas apps verificadas por rango) y enlaces a `/firmware/[version]`. *(D2, RF3, CA2)*
- [x] **T7 — Portada nueva.**
  - Hero con la frase de valor, el buscador y un fondo animado que se puede pausar.
  - Cuatro tarjetas de sección con adelanto: Buscar con ejemplos, 3 alertas, top 3 y selector de firmware.
  - Bloque "Qué ofrece Prospero Codex", con hueco para la futura guía (D6), y el pie.
  - La portada no repite el ranking completo ni la lista de alertas. *(D1, RF1, CA1)*
- [x] **T8 — Bento de alertas.** Cada tarjeta lleva imagen: miniatura en los vídeos y cascada de T4 en las apps. El tamaño y la altura dependen de la imagen y la importancia, para que no queden cajas vacías. Los badges, la fuente, la fecha y el firmware no cambian. *(RF5, CA4)*
- [x] **T9 — `/buscar`.**
  - Iconos de marca de GitHub y YouTube (SVG de Simple Icons, CC0) y un acento de color por fuente con buen contraste.
  - Miniatura en los resultados de vídeo.
  - Los fragmentos del mismo documento, agrupados en una tarjeta, ordenada por su mejor fragmento.
  - El contrato de `/api/search` no cambia, y el formulario GET nativo se mantiene. *(RF4, CA3)*
- [x] **T10 — Movimiento aplicado.** Aparición escalonada en tarjetas y listas, contadores animados en las cifras, sparklines y barras de score que se dibujan al entrar, hover con elevación y transiciones entre páginas. Con movimiento reducido, solo fundidos y sin parallax. Se repite la medición de T3. *(D4, RF6, CA6, CA7)*
- [x] **T11 — Pasada de diseño** (`ux-design`). Con `scripts/browser.mjs` sobre todas las páginas públicas, en claro y oscuro, a 375, 768 y 1366 px. Se revisan contraste (también el de los acentos por fuente), foco, teclado, CLS, movimiento reducido y JS desactivado. *(CA6, CA8)*

## Cierre
- [x] **T12 — Skills** (orquestador). `ui-design-system`: Motion, View Transitions, `AppImage` y la cascada, `remotePatterns`, movimiento reducido y el presupuesto de +40 KB. `data-visualization`: gráficos que se dibujan al entrar. Comprobar que la idea de la guía sigue en `docs/README.md`. *(CA10)*
- [x] **T13 — Verificación local** (orquestador). En verde: pgTAP, ruff, pytest, lint, typecheck, vitest y build. Con `next build` + `next start` y datos reales de la BD local:
  - 200 en `/`, `/buscar`, `/alertas`, `/ranking`, `/firmware` y `/firmware/13.60`;
  - 404 en las rutas que no existen;
  - las imágenes remotas cargan;
  - la medición final de JS. *(CA1–CA4, CA7)*
- [x] **T14 — Despliegue en dos pasos** (orquestador y usuario):
  1. Migración y workers → CI → `migrate` (lo aprueba el usuario). El sync de catálogos sale pronto si el commit del catálogo no cambia, así que para rellenar ya los iconos se pone `catalog_sources.last_sha = NULL` en `prosperostore` (con permiso del usuario; no genera alertas falsas) y se lanza `ingest-alerts`.
  2. Web → Vercel → comprobar en producción las páginas y las imágenes. *(CA9)*

## Medición de JS (primera carga, gzip; método de SPEC012)
Línea base de SPEC012: 137,6 KB; techo de las públicas: 177,6 KB (+40, D8).

| Ruta | Antes de SPEC013 | Tras T3 | Sobre 137,6 |
|---|---|---|---|
| `/` | 141,2 | 164,8 | +27,2 |
| `/alertas` | 139,8 | 162,9 | +25,3 |
| `/buscar` | 139,8 | 141,1 | +3,5 |
| `/estado` | 139,8 | 141,1 | +3,5 |
| `/firmware/[version]` | 141,2 | 142,5 | +4,9 |
| `/admin/ranking` | 153,4 | 153,4 | 0 (el panel no cambia) |

- Tras T4–T6 (verificado por el orquestador): `/` 170,9 · `/ranking` 170,9 · `/alertas` 163,7 · `/firmware` 145,1 · `/firmware/[version]` 142,5 · `/buscar` 141,1 · `/estado` 141,1 · `/admin/ranking` 153,4. Margen en `/`: 6,7 KB.
- Tras T7–T9 (verificado por el orquestador): `/` 173,7 · `/ranking` 170,9 · `/alertas` 168,9 · `/buscar` 150,5 · `/firmware` 145,1 · `/firmware/[version]` 142,5 · `/estado` 141,1 · `/admin/ranking` 153,4. Margen en `/`: 3,9 KB.
- Tras T10 (verificado por el orquestador): `/` 174,2 · `/ranking` 171,4 · `/alertas` 168,9 · `/buscar` 150,5 · `/firmware` 145,5 · `/admin/ranking` 153,4. Margen en `/`: 3,4 KB. Recharts fuera de la primera carga.
- Final, tras T11 (verificado por el orquestador en T13): `/` 174,5 · `/ranking` 171,7 · `/alertas` 169,2 · `/buscar` 150,8 · `/firmware` 145,7 · `/firmware/[version]` 142,8 · `/estado` 141,3 · `/admin/ranking` 153,4 · `/admin/login` 148,5. Margen en `/`: 3,1 KB. Recharts fuera de la primera carga en todas. T11 corrigió además el CLS de la matriz de `/firmware/[version]` (hallazgo de SPEC012) y de los fallback de `/firmware`.
- T3: el núcleo de `motion/react` (~18,8 KB) solo lo cargan las rutas que usan `Stagger` o `HoverLift`, y las features de `domAnimation` van en diferido.
- `experimental.viewTransition` ya no existe en Next 16.5; las transiciones se hacen con `<ViewTransition>` en `(public)/template.tsx`.
- Las páginas públicas viven ahora en el grupo `src/app/(public)/`.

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

- Desplegada el 18-12-2026: 8afd9f2 (migración y workers, `migrate` aprobado, `last_sha` de ProsperoStore a NULL y `ingest-alerts`: 270 fichas actualizadas, 0 alertas nuevas) y 19bad59 (web). En producción: públicas 200, `/firmware/abc` y `/nope` 404, `/admin` 307, e iconos de `raw.githubusercontent.com` servidos en `/alertas`.
