# Tasks — SPEC012

Punto de partida: la prueba de concepto (copia de `apps/web` en el scratchpad del orquestador, `poc/web`). Se reutiliza su código revisado. Se quita el paquete externo `cn`.

Línea base de JS de primera carga (gzip): públicas 137,6 KB, `/admin/login` 134,3 KB, resto de `/admin/*` 137,6 KB.

- [x] T1 — Base: shadcn/ui (Radix, neutra) con `components.json`, `src/lib/utils.ts` (`cn` local), tokens y `--warning` en `globals.css`, Geist sin Arial, `ThemeScript` en `<head>` y `ThemeToggle` de tres botones. Sin paquete `cn`. (cubre RF1–RF3, CA2, CA3)
- [x] T2 — Shell del panel: menú lateral con `aria-current` y cajón móvil (`Sheet`) cargado en diferido. `SubmitButton` y `ConfirmDialog` (mejora progresiva: sin JS envía directamente). (cubre RF5, RF6, RF8, CA4)
- [x] T3 — Panel: login, candidatos (formulario por fila, ignorar suelto, barra de lote fija) y ranking. (cubre RF6, RF7, CA5, CA6)
  - Incluye el arreglo del foco del cajón móvil (CA4): `onCloseAutoFocus` devuelve el foco a "Abrir menú del panel".
  - Verificado con `next start` y el navegador headless: una doble pulsación envía una sola petición en Aprobar, en ignorar suelto y en el lote. La barra de lote queda fija y visible en 375, 768 y 1280 px, y desactivada con 0.
  - JS de primera carga (gzip): `/admin/login` 148,8 KB, `/admin/ranking` 153,9 KB, `/admin/candidatos` 154,8 KB.
  - Queda para T11: a 375 px la barra de lote ocupa 162 de 800 px (compactarla), las casillas `size-4` tienen poca zona táctil y `muted-foreground` en claro da 4,74:1. Los tokens `--ring` e `--input` se oscurecieron por contraste 3:1 y hay que revisarlos en la pasada final.
- [x] T4 — Panel: alertas y firmware, con confirmación en `removeChannel`, `removeCatalog` y `deleteFirmwareEntry`. (cubre RF6, RF8, CA5, CA7)
  - Las tres acciones ya no exigen la casilla `confirm` en el servidor (CA13). `ConfirmDialog` tiene la prop `verb` ("Quitar" o "Borrar"), y `Table` tiene `regionLabel` para que la región con scroll sea accesible con teclado. En `format.ts` se añade `formatDate`.
  - Contraste del botón destructivo, medido con el navegador: claro 8,60 normal y 5,07 en hover; oscuro 9,67 normal y 5,05 en hover. La insignia "⚠ Desfasada" da 7,91 en claro y 9,49 en oscuro.
  - JS de primera carga: `/admin/alertas` y `/admin/firmware` 154,6 KB. El chunk de AlertDialog queda fuera de la primera carga.
  - Queda abierto: a 1024 px la tabla de candidatos desborda (764 px de contenido frente a 720 de contenedor) y esa región no es accesible con teclado. Hay que arreglar el layout o el ancho mínimo en T5 o T11. A 375 px, los campos de URL se ven recortados (comportamiento normal).
- [x] T5 — Panel: repos, descubrimiento (confirmación en `deleteTopicGroup` y `deleteTextQuery`), historial y resumen. (cubre RF6, RF8, CA5, CA7)
  - `untrackRepo` ya no exige la casilla `confirm` y no pide confirmación (D4). El botón lleva el nombre del repo en su `aria-label`, y una nota encima de la lista dice que afecta solo a ese repo. `deleteTopicGroup` y `deleteTextQuery` usan `ConfirmDialog` con el elemento nombrado. `flash.tsx` pasa a tokens, `globals.css` añade `scroll-padding-bottom` para que la barra de lote no tape el foco, e historial no desborda a 375 ni a 768 px.
  - Candidatos ya no desborda: la tabla pasa de `lg` a `xl`. `scrollWidth` frente a `clientWidth`: 343/343 a 375 px, 464/464 a 768, 720/720 a 1024 y 960/960 a 1280.
  - Verificado con `next start` y el navegador headless:
    - el diálogo nombra la búsqueda, Escape no envía nada y el foco vuelve al botón;
    - dejar de seguir con doble pulsación envía un solo POST;
    - contraste de texto en las cinco pantallas: mínimo 4,74 en claro y 6,85 en oscuro, sin fallos.
  - JS de primera carga (gzip): `/admin`, `/admin/repos` y `/admin/historial` 154,0 KB, `/admin/descubrimiento` 154,6 KB y `/admin/candidatos` 154,8 KB.
  - Queda para T11 (de `ux-design`):
    - el anillo de foco `ring-ring/50` da entre 1,8 y 2,9:1 (hay que pasar a `ring-ring`, `ring-destructive` y `ring-offset-2`), y el borde `--input` en claro da 2,88:1;
    - falta el enlace "Saltar al contenido";
    - la barra de lote a 375 px es demasiado alta;
    - el destructivo dentro del diálogo es "suave", y el botón outline en claro se ve poco;
    - no hay token `--success`.
  - **Hallazgo:** sin JS, el contenido que llega por streaming dentro de `Suspense` se queda en `<div hidden>` (panel, login y páginas públicas). Viene de antes de SPEC012 (Cache Components y PPR). Resuelto con la decisión D6 de la spec: la web necesita JS, y CA13 y RNF3 se relajan a "formularios nativos".
- [x] T6 — Públicas: cabecera con navegación e interruptor, componente de badges (vigencia y matriz) y `/estado`. (cubre RF4, RF9, CA8)
  - `SiteHeader` es de servidor y cada página pasa `current`: un layout `(public)` con `usePathname` costaba +9,4 KB. El `ThemeToggle` deja de flotar en el layout raíz y pasa a la cabecera pública, la barra lateral del panel, el cajón móvil y el login, con iconos SVG en línea.
  - `StatusBadge` (`src/components/status-badge.tsx` y `src/lib/status.ts`, con test) muestra icono y texto para la vigencia y la matriz. Hay un token nuevo, `--success`. Se usa en el radar y en `/admin/firmware`. `/estado` usa `Card` y `Table`.
  - Contraste de los badges (claro / oscuro): success 8,95 / 9,68, warning 7,91 / 9,49, neutral 16,44 / 14,50 y danger 5,15 / 6,85. Anillo de foco de la cabecera: 7,46 / 8,92. En la comprobación del orquestador, ningún texto falla en `/`, `/alertas`, `/estado`, `/firmware/13.60` ni `/admin/firmware` (mínimo 4,74 / 6,85). El tema se recuerda al recargar y no hay errores en la consola.
  - JS de primera carga (gzip, método de esta lista): `/`, `/estado` y `/firmware/[version]` 139,8 KB, `/alertas` 138,8, `/admin/login` 148,7, `/admin/*` de 153,6 a 154,5. Las cifras del agente salen unos 3,4 KB más altas: manda este método.
  - Para T10: la sangría del JSX de las páginas públicas está irregular, y quedan colores sueltos en `alert-item.tsx` y en los componentes de ranking (T8 y T9). Para T11: el fondo del botón activo del interruptor contrasta 1,09 con la página (añadir `ring-1 ring-border`).
- [x] T7 — Públicas: `/firmware/[version]` con la matriz visual (chart de shadcn y tabla equivalente), y su resumen en `/`. (cubre RF10, CA9)
  - Matriz: una barra de rango por herramienta (`firmware_min`–`firmware_max`, con flecha si es "en adelante") y una línea en la versión consultada. El estado va con icono y texto en el eje, y la barra cambia de forma (sólida, rayada o con borde discontinuo). Se navega con teclado (un tab stop, flechas, Inicio y Fin) y una región `role=status` anuncia la herramienta. La tabla equivalente va en un `<details>`, con fuente y fecha.
  - Recharts va en `src/components/ui/chart.tsx` (copiado a mano, sin `"cn"`) y se carga en diferido con `next/dynamic` (D7). `src/lib/radar-matrix.ts` tiene tests. El resumen de `/` son recuentos con `StatusBadge`, sin Recharts, y `firmware-form.tsx` está migrado.
  - Dependencia nueva: solo `recharts` ^3.11.3 (RNF5).
  - Contraste (claro / oscuro): barra "Funciona" 10,08 / 13,02, rayado "Parcial" 9,35 / 12,40, borde "Parcheado" 5,15 / 6,21 y texto del eje 4,74 / 6,94. Todos los elementos gráficos superan 3:1.
  - Verificado por el orquestador con `next start`:
    - HTTP: `/firmware/13.60` 200, `/firmware/abc` 404, `/firmware/13.6` 308 y `/admin` 307;
    - las flechas anuncian la herramienta;
    - ningún texto falla en claro ni en oscuro;
    - sin desborde a 375 px y sin errores en la consola.
  - JS de primera carga: `/firmware/[version]` 141,2 KB, `/` y `/estado` 139,8, `/alertas` 138,8, `/admin/*` de 153,4 a 154,3. Ninguna ruta lleva Recharts en la primera carga. El chunk diferido de Recharts pesa 110,9 KB gzip.
  - Abierto: a 375 px se oculta el tick "9.00" (`interval={0}`), y los nombres de más de 20 caracteres se truncan en el eje (el nombre completo está en la tabla). Para T10: `matrix-table.tsx` importa `formatDate` de `@/lib/admin/format`, hay que moverlo a un módulo común.
- [x] T8 — Públicas: `/alertas` y el bloque de alertas de `/` con Bento Grid y tarjetas de vídeo con miniatura. (cubre RF11, CA10)
  - Bento Grid (`alert-grid.tsx`, con funciones puras y 13 tests en `src/lib/alerts-layout.ts`): una alerta destaca (2 columnas en `lg`) si su `alertScore` es al menos el 70 % del máximo de la lista. `packSpans` rellena las filas sin `dense`, así que el orden del DOM coincide con el visual.
  - `AlertTypeBadge` va sobre `TONE_CLASSES`. La tarjeta de YouTube lleva una miniatura `i.ytimg.com/vi/<id>/mqdefault.jpg` en un `<img>` con `width`/`height`, `loading="lazy"` y `alt`. El id se saca de `source_url`. Hay un enlace principal por tarjeta (el título, estirado sobre ella), con fuente y fecha. El aviso de "puede no estar al día" va antes del grid.
  - Contraste (ux-design, claro / oscuro): las etiquetas de tipo van de 5,15 a 16,44 / de 6,85 a 14,50, y la meta da 4,74 / 6,94.
  - Verificado por el orquestador con `next start`: en `/alertas` y `/`, ningún texto falla (mínimo 4,74 / 6,85) a 375, 768 y 1280 px. Sin desborde. Las 7 miniaturas tienen `alt`, tamaño fijo y `lazy`. Sin errores en la consola. El orquestador pasó a tokens el pie de `/`.
  - JS de primera carga: `/` y `/alertas` 139,8 KB.
  - Abierto: `active_alerts` no trae `status`, así que no hay badge de vigencia por alerta. Solo se ven 4 de los 8 tipos con datos locales. El aviso de revisión desfasada no se ha visto en pantalla (no hay datos). Densidad de miniaturas en `/` (decidir en T11).
- [x] T9 — Ranking: sparklines de actividad desde `github_repo_snapshots` en la ventana `trend_window_days`, con texto alternativo. (cubre RF10, CA9)
  - `src/lib/activity-trend.ts` es una función pura con 10 tests: toma la última muestra de cada día UTC, usa las estrellas o, si están planas, `commits_30d`, y construye el texto alternativo. `src/lib/get-activity-trend.ts` hace una sola consulta con `in` y la fecha, paginada por el tope de PostgREST, con `cacheTag(ranking)` y `cacheLife("hours")`.
  - La sparkline (`activity-sparkline.tsx` y `sparkline-chart.tsx`) se carga en diferido (D7), en una caja fija de 96×32, decorativa y sin animación con `reduce`. El texto alternativo sale del servidor, por ejemplo "Estrellas en 7 días: de 1429 a 1444, subiendo". Con menos de 2 días se muestra "Sin datos suficientes de tendencia". La fila se apila hasta `lg`, para evitar que el nombre se parta entre 768 y 1023 px. Los componentes de ranking pasan a tokens.
  - Contraste (ux-design, claro / oscuro): trazo que sube 10,08 / 14,37, que baja 5,15 / 6,85 y plano 4,74 / 7,66.
  - Verificado por el orquestador con snapshots de prueba en local, ya borrados (vuelven a ser 23): 5 sparklines con su texto y 8 filas sin datos. Sin fallos de contraste en claro ni en oscuro, sin desborde a 375, 768, 1024 y 1280 px y sin errores en la consola.
  - JS de primera carga: `/` 141,2 KB. Recharts sigue fuera de la primera carga en todas las rutas.
  - Para T11: la pista de la barra de score da 1,26:1 en claro (decorativa). Decidir si la fila debe ser tabla ya a 768 px.
- [x] T10 — Limpieza: retirar `src/lib/admin/ui.ts`, grep de colores sueltos y de `"cn"`, medición final de JS con la tabla de antes y después aquí. (cubre RNF1, RNF4, CA1, CA11, CA14)
  - El fichero estaba en `src/components/admin/ui.ts` (no en `src/lib/admin/`) y se ha borrado. Su último uso, `gate.tsx`, pasa a `SubmitButton`. `formatDate` y `formatDateTime` pasan a `src/lib/format.ts`, y `lib/admin/format.ts` los reexporta. La sangría de las páginas públicas está corregida.
  - Grep de colores sueltos en `src/app` y `src/components` (fuera de `ui/`): 0. Imports de `"cn"`: 0. El paquete `cn` no está en `package.json`.
  - Lint, typecheck, 160 tests y build en verde. La tabla de rutas es idéntica a la de la línea base (`/` con revalidación de 1 m y expiración de 1 h).
  - JS de primera carga (gzip, suma de `firstLoadChunkPaths` con `zlib.gzipSync` por chunk):

    | Ruta | Antes | Después | Diferencia | Presupuesto |
    |---|---|---|---|---|
    | `/` | 137,6 | 141,2 | +3,6 | +5 |
    | `/alertas`, `/estado` | 137,6 | 139,8 | +2,2 | +5 |
    | `/firmware/[version]` (gráfico) | 137,6 | 141,2 | +3,6 | +60 |
    | `/admin/login` | 134,3 | 148,5 | +14,2 | +20 |
    | `/admin`, `/admin/repos`, `/admin/historial`, `/admin/ranking` | 137,6 | 153,4 | +15,8 | +20 |
    | `/admin/alertas`, `/admin/descubrimiento`, `/admin/firmware` | 137,6 | 154,1 | +16,5 | +20 |
    | `/admin/candidatos` | 137,6 | 154,3 | +16,7 | +20 |

    Ninguna ruta lleva Recharts en la primera carga. El chunk diferido de Recharts (D7) pesa 110,9 KB gzip y se descarga en `/firmware/[version]` y `/`.
- [x] T11 — Pasada de accesibilidad y formularios nativos (`ux-design`): teclado, foco, contraste AA en los dos temas y que cada acción guarde o borre con un POST del formulario tal cual (D6). (cubre RNF2, RNF3, CA12, CA13)
  - Anillo de foco `ring-2 ring-ring` (más `ring-offset-2` en botones, badges y menú), con `ring-destructive` en los destructivos: de 7,1 a 7,5 en claro y de 8,1 a 8,9 en oscuro (destructivos 5,15 / 6,21). Tokens: `--muted-foreground` claro 0,52 (5,04 sobre `muted`) e `--input` claro 0,62 y oscuro 45 % (borde 3,64 / 4,52). `outline` con `border-input`. El botón activo del tema, invertido (19,8 / 18,97). `--destructive-foreground` y variante `destructive-solid` para confirmar dentro del diálogo (4,94 / 6,85).
  - "Saltar al contenido" en el layout raíz, con `<main id="contenido" tabIndex={-1}>` en todas las pantallas. Barra de lote a 375 px: de 162 a 90 px (el motivo aparece con al menos 1 seleccionado). `scroll-padding-bottom` con 0 controles tapados en 375, 768, 1024 y 1280. Casillas de 24×24. Tick "9.00" visible (`interval={0}`). En `/`, miniaturas solo en las alertas destacadas.
  - Teclado: 13 pantallas sin trampas. Los 5 `ConfirmDialog` y el cajón móvil atrapan el foco, Escape lo devuelve al disparador, y con `reduce` no hay animaciones.
  - CA13 (D6): un POST del formulario tal cual, sin el JS del cliente, borra en `deleteFirmwareEntry`, `deleteTopicGroup`, `deleteTextQuery`, `removeChannel` y `removeCatalog` (filas de prueba), y deja de seguir en `untrackRepo` (restaurado).
  - Verificación completa del orquestador antes del commit:
    - lint, typecheck, 160 tests y build en verde, con la tabla de rutas igual a la línea base;
    - `/` 200, `/firmware/abc` 404, `/firmware/13.6` 308 y `/admin` 307;
    - el script del tema va en `<head>`;
    - en las 13 pantallas, a 375 y 1280 px y en los dos temas: ningún fallo de contraste (mínimo 5,15 en claro y 6,85 en oscuro), sin desbordes, primer Tab en "Saltar al contenido" y sin errores en la consola.
  - JS: sin cambios respecto a T10 (`/admin/candidatos` 154,4).
  - Abierto: `/admin/candidatos` tiene más de 250 paradas de Tab (paginar o saltar a la barra si molesta), y el destructivo suave da 5,15 en claro (pasa con poco margen).
- [x] T12 — Skills `ui-design-system` y `data-visualization`, precarga en `frontend` y `ux-design` y actualización de `ux-design.md`. (cubre RF12, CA15)
  - `.claude/skills/ui-design-system/SKILL.md` (con las reglas de T11) y `.claude/skills/data-visualization/SKILL.md`, precargadas en `frontend` y `ux-design`. La sección de shadcn de `ux-design.md` está al día, y en `AGENTS.md` está la lista de skills. A la vez se cambió la regla de revisión: el diseño se revisa una vez por spec, y la verificación por tarea es ligera.
- [x] T13 — Despliegue en Vercel y comprobación en producción. Cierre de la spec. (cubre CA16)
  - Commit 890feca con push el 17-12-2026. La CI salió en verde (`migrate` skipped, sin migración) y Vercel desplegó.
  - En producción: `/`, `/alertas`, `/estado` y `/firmware/13.60` dan 200, `/firmware/abc` 404, `/firmware/13.6` 308, `/admin` 307 sin sesión y `/admin/login` 200. El script del tema va en `<head>` y aparece "Saltar al contenido".
  - El humano comprobó el tema y el panel con el usuario admin real: todo correcto.
