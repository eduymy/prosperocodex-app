# SPEC012 — Sistema de diseño con shadcn/ui
Estado: approved   ·   Depende de: SPEC006, SPEC011

## Contexto
La web funciona, pero cada pantalla lleva estilos sueltos de Tailwind:
- colores `sky`, clases repetidas en `src/lib/admin/ui.ts` y nada que no sea neutro;
- el tema oscuro sigue `prefers-color-scheme`, sin interruptor;
- `globals.css` fuerza Arial y pisa Geist.

En el panel hay problemas de uso confirmados por el humano:
- Los botones no muestran que se está guardando. No se sabe si la acción está en marcha, y eso lleva a pulsar varias veces.
- En Candidatos, el lote "ignorar" queda al final de 50 filas y no se ve.
- No hay navegación lateral, y las acciones que borran datos no piden confirmación.

Antes de redactar esta spec se hizo una **prueba de concepto medida** (16-12-2026) sobre una copia de `apps/web`:
- **Base**: shadcn/ui (preset radix-nova, base neutra, iconos lucide) sobre Tailwind 4 con `@tailwindcss/turbopack`.
- **Tema**: script inline sin parpadeo.
- **Panel**: menú lateral, `SubmitButton` con `useFormStatus` y Candidatos reestructurada.

Resultados:
- La **tabla de rutas del build no cambia**: todo sigue con prerender parcial (`/` con revalidación de 1 min).
- Sin errores de hidratación. Lint, typecheck, 133 tests y build en verde.
- JS de primera carga (gzip):

| Ruta | Antes | Después |
|---|---|---|
| `/`, `/alertas` | 137,6 KB | 140,2 KB (+2,6) |
| `/admin/login` | 134,3 KB | 137,0 KB (+2,7) |
| `/admin/candidatos` | 137,6 KB | 168,1 KB (+30,5) |
| `/admin/ranking` | 137,6 KB | 166,3 KB (+28,7) |

  El aumento en `/admin/*` viene sobre todo del `Sheet` (cajón móvil) de Radix y de `tailwind-merge`.

Lecciones de la prueba:
1. Un selector de tema con `DropdownMenu` en el layout raíz subía `/` en +45 KB. Hacen falta tres botones simples.
2. `useFormStatus` solo ve el `<form>` padre. Un botón enlazado desde fuera con `form=` no ve el estado de envío.
3. El CLI de shadcn (4.24) generó `import { cn } from "cn"`, un paquete externo, en vez del helper local. Hay que revisar cada componente que se añade.
4. `shadcn init` falla tras el TLS inspeccionado del equipo. Se resuelve con `NODE_EXTRA_CA_CERTS` (certificados raíz de Windows exportados), nunca desactivando la verificación.

## Objetivo
Un único sistema de diseño, sobrio y accesible, en toda la web:
- tema claro, oscuro o sistema con interruptor;
- panel con menú lateral, aviso de guardado en todos los botones y confirmación en lo irreversible;
- páginas públicas con cabecera, badges de vigencia, gráficos y tarjetas;
- todo sin perder el prerender ni cargar JS de más.

## Alcance
**Dentro**
- Inicialización de shadcn/ui (Radix) y tokens de tema en `globals.css`, con el arreglo de Geist.
- Interruptor de tema y menú lateral del panel.
- `SubmitButton` y diálogo de confirmación.
- Migración de **todas** las pantallas:
  - panel: login, resumen, repos, candidatos, descubrimiento, alertas, firmware, ranking e historial;
  - públicas: `/`, `/alertas`, `/estado` y `/firmware/[version]`.
- Retirar `src/lib/admin/ui.ts`.
- Gráficos con los charts de shadcn/ui (Recharts): sparklines de actividad en el ranking y matriz visual de firmware.
- Badges de estado, Bento Grid en las alertas y tarjetas de vídeo con miniatura.
- Skills `ui-design-system` y `data-visualization` en `.claude/skills/`, y su precarga en `frontend` y `ux-design`.

**Fuera**
- Cambios en la BD, en los workers, en las server actions (salvo lo que pida la estructura de los formularios) o en los cargadores de datos. No hay migración.
- Un "deshacer" de las acciones.
- Internacionalización.
- Modo de alto contraste propio (basta con cumplir WCAG AA).
- El buscador y el chat (SPEC007).

## Requisitos funcionales
- **RF1 — Base.**
  - shadcn/ui con Radix, estética **neutra** y un color de acento solo para los estados.
  - Los componentes se copian en `src/components/ui/` y usan el helper local `cn` de `src/lib/utils.ts` (`clsx` + `tailwind-merge`). Ni el paquete externo `cn` ni ningún import suyo.
  - `shadcn` como devDependency.
- **RF2 — Tokens.**
  - Colores, radios y tipografía como variables CSS en `globals.css`, con variante `dark` por clase (`@custom-variant dark`). Token `--warning` para los avisos.
  - La fuente es Geist (sans y mono), sin Arial.
  - Los componentes nuevos o migrados no usan colores sueltos de la paleta (`sky-500`, `red-600`, etc.), solo tokens.
- **RF3 — Tema.**
  - Claro, oscuro o sistema, guardado en `localStorage.theme`.
  - Un script inline en `<head>` aplica la clase `dark` y `color-scheme` antes del primer pintado. `<html>` lleva `suppressHydrationWarning`.
  - El layout raíz no lee `cookies()`.
  - El interruptor son tres botones con `aria-pressed`, sin menú de Radix.
- **RF4 — Cabecera pública.**
  - Las páginas públicas comparten una cabecera con el nombre del sitio, la navegación (Inicio, Alertas, Estado) y el interruptor de tema.
  - El interruptor no flota sobre el contenido.
- **RF5 — Menú lateral del panel.**
  - Barra lateral fija a partir de `md`, con la sección activa marcada con `aria-current="page"` y con algo más que el color. En móvil, un cajón (`Sheet`) que se abre con un botón.
  - **El cajón se carga en diferido** (`next/dynamic` o equivalente), para que no pese en la primera carga.
  - El layout sigue siendo Server Component, con `instant = false` y la sesión en `Suspense`. Solo la lista de enlaces y el cajón son de cliente.
- **RF6 — Aviso de guardado.**
  - **Todo** botón que envía un formulario del panel muestra mientras se envía un spinner (que respeta `prefers-reduced-motion`), el texto de `pendingText` ("Guardando…", "Aprobando…") y queda desactivado hasta que llega la respuesta. Así no se puede pulsar dos veces.
  - Va dentro del `<form>` que envía. Los formularios se estructuran para que así sea (un `<form>` por fila cuando hace falta).
  - Un formulario no anida otro: el lote usa el atributo `form=` solo en las casillas.
- **RF7 — Candidatos.**
  - Tabla con un formulario por fila (categoría y Aprobar) y una casilla de selección.
  - En "Pendientes", una barra fija abajo con "N de M seleccionados", "Seleccionar todos", el motivo y "Ignorar seleccionados (N)", desactivado con 0.
  - Se puede ignorar un candidato suelto desde su fila.
  - En "Ignorados" no hay casillas sin acción.
- **RF8 — Confirmación de lo irreversible.**
  - Las acciones que **borran datos** piden confirmación en un diálogo accesible (foco atrapado, Escape cancela, el foco vuelve al botón). Son:
    - borrar una entrada de la matriz (`deleteFirmwareEntry`);
    - borrar un grupo de topics (`deleteTopicGroup`) o una búsqueda (`deleteTextQuery`);
    - quitar un canal (`removeChannel`) o un catálogo (`removeCatalog`).
  - El diálogo nombra lo que se va a borrar.
  - Lo reversible no pide confirmación:
    - ignorar candidatos (se recuperan desde Ignorados);
    - dejar de seguir un repo (`untrackRepo`, se vuelve a seguir);
    - descartar una señal (se restaura).

    Su botón dice cuántos elementos afecta.
  - Sin JS, la acción funciona sin confirmación (mejora progresiva).
- **RF9 — Badges de estado.**
  - Un único componente para el estado de vigencia: `active` → "Activo", `deprecated` → "Obsoleto", `warning` → "Alerta".
  - También para los estados de la matriz: `works` → "Funciona", `partial` → "Parcial", `patched` → "Parcheado".
  - Cada estado tiene texto e icono, no solo color, y contraste AA en los dos temas.
- **RF10 — Gráficos.**
  - **Sparkline de actividad** por app en el ranking: estrellas o commits de 30 días según `github_repo_snapshots`, en la ventana `trend_window_days` de `score_settings`. Lleva un texto alternativo con el valor inicial, el final y la tendencia.
  - **Matriz visual de firmware** en `/firmware/[version]` (y su resumen en `/`): herramientas por filas y estado por color, icono y texto. Se puede navegar con teclado y tiene una tabla equivalente para los lectores de pantalla.
  - Los gráficos son islas de cliente **solo en las rutas que los usan**, con los datos ya resueltos en el servidor (el JS de Recharts no entra en el resto de rutas).
- **RF11 — Alertas y vídeos.**
  - `/alertas` y el bloque de alertas de `/` usan un Bento Grid. Las alertas de más peso ocupan más espacio.
  - Las alertas de YouTube se muestran como tarjetas de vídeo con miniatura (`i.ytimg.com`, con `alt`, tamaño fijo y carga diferida), título, canal y fecha.
  - Cada tarjeta mantiene su fuente con enlace y fecha (regla de dominio 3).
- **RF12 — Skills.**
  - `ui-design-system`: tokens, componentes, `SubmitButton`, confirmación, badges, revisión del CLI y presupuesto de JS.
  - `data-visualization`: charts de shadcn, accesibilidad y datos resueltos en el servidor.

  Se precargan en `frontend` y `ux-design`, y la sección shadcn de `ux-design.md` se actualiza.

## Requisitos no funcionales
- **RNF1 — Rendimiento.** La tabla de rutas del build no cambia. Presupuesto de JS de primera carga (gzip, mismo método que la prueba: suma de `firstLoadChunkPaths` de `.next/diagnostics/route-bundle-stats.json`):
  - páginas públicas sin gráficos: como mucho +5 KB sobre la línea base (137,6 KB);
  - `/admin/*`: como mucho +20 KB;
  - rutas con gráficos: como mucho +60 KB.
  El resultado medido se anota en `tasks.md`. El presupuesto mide **la primera carga**. Recharts se carga en diferido (`next/dynamic`), fuera de esa medición, y su chunk (~111 KB gzip) se anota aparte (D7).
- **RNF2 — Accesibilidad.**
  - WCAG 2.2 AA: contraste (incluido `muted-foreground`), foco visible, todo usable con teclado y etiquetas en los campos.
  - Los estados no dependen solo del color. Se respeta `prefers-reduced-motion`.
- **RNF3 — Mejora progresiva.** Los botones siguen siendo formularios nativos: `SubmitButton` y `ConfirmDialog` son `type="submit"` dentro de su `<form>`, y las server actions no dependen de nada que solo ponga el JS del cliente (casillas de confirmación, campos rellenados por script). Sin JS, el tema cae a "sistema". La web **sí necesita JS** para mostrar el contenido que llega por streaming (D6).
- **RNF4 — Coherencia.** Un grep de colores sueltos de la paleta en `src/app` y `src/components` (fuera de `ui/`) no devuelve nada al terminar.
- **RNF5 — Seguridad de la cadena.** Cada componente que añade el CLI se revisa en el diff: imports y dependencias nuevas. No se añade ninguna dependencia que no esté en la lista de la prueba (`radix-ui`, `class-variance-authority`, `clsx`, `tailwind-merge`, `lucide-react`, `tw-animate-css`) más `recharts` sin anotarla aquí.

## Decisiones (16-12-2026)
- **D1**: shadcn/ui con **Radix**, y el cajón móvil en diferido. Base UI se descarta.
- **D2**: estética **neutra**, con acento solo en los estados. El tema **solo en `localStorage`**: una cookie obligaría a leerla en el layout raíz y haría dinámicas todas las páginas.
- **D3**: el alcance es **el panel y las páginas públicas**, con gráficos, badges, Bento Grid y tarjetas de vídeo.
- **D4**: confirmación **solo para lo que borra datos**. Lo reversible no la pide.
- **D5**: los gráficos con los charts de shadcn/ui (Recharts). HeroUI y Tremor quedan descartados.
- **D6** (17-12-2026): con Cache Components y prerender parcial, el contenido que va dentro de `Suspense` llega por streaming y, sin JS, se queda en `<div hidden>`. Afecta al panel (también al login) y a las páginas públicas, y viene de antes de esta spec. El humano decide **aceptar que la web necesita JS** para mostrar ese contenido, y no rehacer la carga para evitarlo. CA13 y RNF3 se relajan: se conservan los formularios nativos y las acciones que funcionan sin el JS del cliente.
- **D7** (17-12-2026): Recharts pesa unos 111 KB gzip. El humano acepta ese coste **en diferido** en todas las rutas con gráficos (la matriz de `/firmware/[version]` y las sparklines del ranking, también en `/`). Se carga con `next/dynamic` después de la primera carga, y el contenido equivalente (tabla o texto) sale en el HTML del servidor. RNF1 mide solo la primera carga.

## Plan de migración (orden de las tareas)
1. Base: init, tokens, Geist, `cn` local, tema e interruptor.
2. Panel: shell (menú lateral y cajón diferido), `SubmitButton` y diálogo de confirmación.
3. Panel, pantallas: login, candidatos y ranking (desde la prueba), alertas y firmware, repos y descubrimiento, historial y resumen.
4. Públicas: cabecera, badges, `/firmware/[version]` con la matriz visual, `/` y `/alertas` (Bento Grid y tarjetas), y `/estado`.
5. Ranking con sparklines.
6. Retirar `admin/ui.ts`, grep de colores sueltos, medición final, skills y pasada de accesibilidad (`ux-design`).

## Criterios de aceptación
- **CA1** — `pnpm lint`, `typecheck`, `test` y `build` en verde. La tabla de rutas del build es la misma que la de la línea base (mismas rutas, mismo tipo y misma revalidación de `/`).
- **CA2** — Tema:
  - con `next start`, el HTML inicial lleva el script de tema en `<head>`, antes de `<body>`;
  - con el sistema en oscuro y sin preferencia guardada, la página carga oscura sin parpadeo, y con `localStorage.theme = "light"` carga clara;
  - el interruptor cambia el tema y lo recuerda al recargar.
- **CA3** — Fuente: el `body` usa Geist (estilo calculado), no Arial.
- **CA4** — Menú lateral: en escritorio, la sección actual tiene `aria-current="page"`. En móvil, el cajón se abre con teclado, atrapa el foco y se cierra con Escape. El chunk del cajón no está en `firstLoadChunkPaths` de las rutas del panel.
- **CA5** — Aviso de guardado: en cada pantalla del panel, al enviar un formulario el botón queda desactivado con spinner y `pendingText` hasta la respuesta. Una pulsación doble envía una sola petición (comprobado con el panel de red o los logs del servidor).
- **CA6** — Candidatos:
  - la barra de lote es visible sin desplazarse, cuenta los seleccionados y queda desactivada con 0;
  - ignorar en lote y ignorar uno suelto funcionan;
  - Aprobar muestra su aviso de guardado.
- **CA7** — Confirmación: cada acción de RF8 abre un diálogo que nombra el elemento. Cancelar no borra y confirmar sí. Ignorar candidatos, dejar de seguir un repo y descartar una señal no piden confirmación.
- **CA8** — Badges: `active`, `deprecated` y `warning` (y `works`, `partial` y `patched`) se ven con texto e icono y contraste AA en los dos temas.
- **CA9** — Gráficos:
  - el ranking muestra una sparkline por app con datos reales de `github_repo_snapshots` y un texto alternativo con la tendencia;
  - `/firmware/[version]` muestra la matriz visual con su tabla equivalente;
  - Recharts no aparece en `firstLoadChunkPaths` de las rutas sin gráficos.
- **CA10** — Alertas: `/alertas` usa el Bento Grid y las alertas de YouTube se ven como tarjetas con miniatura, canal, fecha y enlace a la fuente.
- **CA11** — Presupuesto de JS (RNF1) cumplido y medido, con la tabla de antes y después en `tasks.md`.
- **CA12** — Accesibilidad: pasada de teclado por todas las pantallas sin trampas de foco. Contraste AA de texto y estados en los dos temas, verificado con una herramienta y con el resultado anotado.
- **CA13** — Formularios nativos (D6):
  - todo botón del panel que guarda o borra es un `type="submit"` dentro del `<form>` que envía;
  - las acciones de borrar no exigen en el servidor ninguna casilla `confirm`;
  - enviando el formulario sin el JS del cliente (por ejemplo, con un POST del formulario tal cual sale en el HTML), la acción guarda o borra sin confirmación.
- **CA14** — Coherencia: `src/lib/admin/ui.ts` ya no existe. El grep de colores sueltos (RNF4) está vacío, y no hay imports de `"cn"` ni el paquete `cn` en `package.json`.
- **CA15** — Las skills `ui-design-system` y `data-visualization` existen, se precargan en `frontend` y `ux-design`, y no contradicen esta spec.
- **CA16** — Producción: tras desplegar en Vercel, `/` devuelve 200, `/admin` 307 sin sesión y `/firmware/abc` 404, y el tema y el panel funcionan con el usuario admin real.

## Preguntas abiertas
- Ninguna bloqueante. Las decisiones D1–D5 resuelven las de la prueba de concepto. Si al medir no se cumple el presupuesto de RNF1, se para y se consulta antes de subirlo.
