---
name: ui-design-system
description: Sistema de diseño de la web de Prospero Codex (shadcn/ui con Radix sobre Tailwind 4, SPEC012) — úsala antes de crear o cambiar cualquier pantalla, componente o estilo de apps/web. Cubre los tokens y el tema, qué componentes hay en src/components/ui, SubmitButton y ConfirmDialog en los formularios del panel, los badges de estado, cómo revisar lo que añade el CLI de shadcn, el presupuesto de JS y cómo medirlo, la accesibilidad mínima, y el movimiento (Motion, View Transitions) y las imágenes (`AppImage`) de SPEC013.
---

# Sistema de diseño (SPEC012)

Manda `docs/SPEC012-sistema-diseno/spec.md`: si esta skill la contradice, se corrige la skill.

## Tokens y tema
- Todo color sale de un **token** de `src/app/globals.css`: `background`, `foreground`, `muted(-foreground)`, `primary`, `secondary`, `accent`, `destructive`, `border`, `input`, `ring`, `card`, `popover`, `chart-1..5`, `warning(-foreground)` y `success(-foreground)`. Cada uno tiene su valor `.dark` y su `@theme inline`.
- **Nada de colores sueltos de la paleta** (`sky-600`, `red-50`, `neutral-500`…) en `src/app` ni en `src/components` fuera de `ui/`. El grep de RNF4 debe dar 0:
  `grep -rnE "(sky|red|green|emerald|amber|yellow|neutral|gray|zinc|slate|blue|purple|violet|orange|rose|pink|indigo|teal|cyan|lime|fuchsia|stone)-[0-9]" src/app src/components --include=*.tsx | grep -v components/ui/`
- Si falta un color, se añade un token (en claro y en oscuro) y se mide el contraste en los dos temas.
- Estética **neutra**: el color se reserva para los estados.
- Fuente Geist (sans y mono); Syne en el nombre y los títulos principales (ver Marca). Variante oscura por clase (`@custom-variant dark`).
- **Tema**: claro, oscuro o sistema, en `localStorage.theme`. `ThemeScript` en `<head>` aplica la clase antes del primer pintado. La cabecera pública usa `ThemeSwitch` (un botón que alterna claro y oscuro) y el panel, `ThemeToggle` (tres botones con `aria-pressed`, sin menú de Radix); comparten `theme-store.ts` y `lib/theme.ts`. Nada de menús de Radix aquí (con uno, `/` subía 45 KB). El layout raíz **no lee `cookies()`**: haría dinámicas todas las páginas.

## Marca (SPEC022)
- **Logo**: `Logo` (`src/components/brand/logo.tsx`, servidor): `currentColor`, decorativo salvo que reciba `label`, tamaño con `size-*`. La geometría está en `logo-geometry.ts`; `src/app/icon.svg` la repite (test `logo.test.ts`), y `favicon.ico` y `apple-icon.png` se generan desde ese SVG. Sin símbolos de Sony o PlayStation.
- **Colores**: `bg-brand` + `text-brand-foreground` (franja o bloque índigo), `bg-brand-accent` + `text-brand-accent-foreground` (lavanda de la sección actual, con algo más que color: peso), `bg-brand-surface` (píldora del menú) y `ring-brand-ring` con `ring-offset-brand` (foco sobre índigo; `ring-ring` no llega a 3:1 ahí). Dentro de una `card` sobre el índigo se usan los tokens normales. No sirven para estados de vigencia ni para el panel.
- **Portada**: bloque `bg-brand` a todo el ancho pegado a la cabecera (una sola pieza, con sombra sólida hacia arriba contra la franja de `page-rise`), contenido en `max-w-5xl`, buscador en `bg-card` opaca y el `Logo` como dibujo de fondo en `text-brand-accent` con poca opacidad. El dibujo no pasa por detrás del texto. Desde `2xl` cuelga del borde de la ventana; por debajo, del de la columna. En oscuro, la tarjeta del buscador lleva `dark:border-brand-accent/40` (solo en la portada). Con letra ampliada no hay desbordes: las filas de `AppRow` usan `@container` (por debajo de 16rem se compactan y de 13rem se apilan), y los badges y nombres largos se parten.
- **Syne**: clase `font-display`, siempre con `font-bold` (solo se carga el 700). Solo el nombre, los `h1` públicos, los títulos de sección de alertas, y el panel y los tramos del radar. La carga `app/(public)/layout.tsx` (`components/brand/fonts.ts`); fuera de `(public)` cae en Geist.

## Campos: la "cápsula" (SPEC025 / D6)
- **Tokens**: `field` (relleno), `field-line` (borde, >= 3:1 sobre `field`, `background`, `field-tint` y `brand`), `field-tint` (tramo con foco y panel de filtros), `field-focus` (foco de campos y tramos) y `action` / `action-foreground` (botón del buscador y del radar, y marca de casillas y radios con `accent-action`). `ring` sigue siendo el foco del resto de la web.
- **Buscador y radar**: un formulario de una sola pieza con las clases de `components/ui/capsule.ts`. Cada etiqueta va visible dentro de su tramo, y el foco es un anillo interior (`inset-ring-2`). El hueco alrededor de cada tramo (4 px en móvil, 6 a 8 px desde `sm`) separa ese anillo del botón, de la línea divisoria y del borde: no se quita. Son cadenas sin `cn`, así que una misma propiedad no se declara dos veces (el envoltorio, el grosor del borde y el tamaño del texto los pone quien las usa).
- **Campos sueltos** (`Input`, `NativeSelect`, `Textarea`): píldora (el textarea, `rounded-2xl`), borde `field-line`, `h-10`; en filas estrechas y tablas del panel, la versión compacta (`h-7`, o `size="sm"` en el desplegable). El texto escrito es de 16 px en móvil (`text-base`).
- **Error**: borde o anillo `destructive`, etiqueta en `destructive` y mensaje con icono que nombra el campo. Con foco, el anillo vuelve a `field-focus`.
- **Buscando**: `SearchLive` pone `data-busy` en su raíz (`group/live`) y el botón cambia el icono por un spinner; el texto del botón no cambia.
- **Sugerencias** (SPEC025 / T3): clases en `components/search/suggestion-classes.ts`; la lista se posiciona contra `data-suggestions-anchor` y va bajo la cabecera (`z-30`). La portada recorta el dibujo del ojo en su propia caja, no en la sección. Con la cápsula en dos filas (móvil), la lista cuelga justo del tramo del texto (`data-attached`) y cubre el resto para leerse como una sola pieza; `suggestion-box.ts` calcula su `top`, sube el campo si el teclado deja ver menos de dos opciones y los tramos llevan 6 px de aire sobre la etiqueta. El aspa de `type="search"` se dibuja en `globals.css`.

## Componentes (`src/components/ui/`)
`button`, `badge`, `card`, `input`, `label`, `native-select`, `textarea`, `table` (con `regionLabel`: la región con scroll es enfocable y tiene nombre), `sheet` (cajón móvil), `alert-dialog`, `submit-button`, `confirm-dialog` (+ `confirm-dialog-content`) y `chart` (Recharts, ver la skill `data-visualization`). El helper es `cn` de `src/lib/utils.ts` (`clsx` + `tailwind-merge`).

Fuera de `ui/`:
- `StatusBadge` (`src/components/status-badge.tsx`, con los datos en `src/lib/status.ts`): **el único** badge para la vigencia (`active` → Activo, `deprecated` → Obsoleto, `warning` → Alerta) y para la matriz (`works` → Funciona, `partial` → Por confirmar; `patched`, que ya no se guarda, → Sin soporte). Lleva icono lucide `aria-hidden` y texto, nunca solo color. Exporta `TONE_CLASSES` (`success | warning | neutral | danger`).
- `AlertTypeBadge` (`src/components/alerts/`) reutiliza esos tonos. El icono y el tono de cada tipo salen de la BD, a través de `src/lib/alert-type-icons.ts` (SPEC033).
- `SiteHeader` (`src/components/site-header.tsx`) es la cabecera pública, de servidor: cada página pasa `current` para el `aria-current`. Un layout con `usePathname` costaba +9 KB. Desde SPEC014 tiene 5 enlaces: Inicio, Buscar, Alertas, Ranking y Radar. En móvil van en una fila propia, cada píldora con el ancho de su texto más el reparto del sobrante (`flex-auto`); hay poco margen a 320 px, así que no caben más sin rediseñarla. La píldora de la sección actual se desliza entre páginas (SPEC022 / D9): es un `span` decorativo con `view-transition-name: nav-pill` bajo los textos (cada uno en un `span` con nombre: `nav-label` el actual y `nav-text-*`, con la clase `nav-text`, los demás), y el fondo translúcido va en el `<nav>`; las capas y la animación están en `globals.css`. Si la página estaba desplazada o hay movimiento reducido, `focus-main.tsx` pone `html[data-nav-jump]` al dejarla y no se anima. Con texto ampliado pasan a otra fila en vez de solaparse (1.4.4): no los fijes en columnas iguales ni uses tamaños de texto en px. El estado del sistema ya no es público: está en el inicio de `/admin`, y `/estado` redirige con un 308 a `/admin` desde `next.config.ts`.
- **Radar** (SPEC023): las listas largas van en filas, no en tarjetas (`RadarRow` y `rowListClass` de `components/radar/radar-row.tsx`, columnas por `@container`), lo verificado antes y lo detectado en un `<details>` por categoría con su número. Los enlaces dentro de una línea usan `textLinkClass` (≥ 24 px). En `/firmware`, el resultado de `?fw=` y lo que va debajo comparten un `<Suspense>` cuyo fallback ya incluye esas secciones: al sustituirse se insertan, no se desplazan (CLS 0). Ahí no se ponen `<Suspense>` internos ni `Reveal`.
- **Radar compacto** (SPEC028): `/firmware` y el detalle van en `<details>` nativos (`disclosure.ts`): categorías con `CategoryList`, "Sin soporte" con `UnsupportedTools` y tramos con `buildTiers`. Una categoría cerrada siempre dice cuántas hay por confirmar y desfasadas. La parte de una barra que depende de la versión usa el token `--range` y contorno, para que no dependa solo del color.
- **Listas largas** (SPEC030): `/ranking` va por páginas de 25 (`paginate`, `RankingPager`; el foco pasa al título de la lista con `PagerFocus`). En el panel, la lista en bloque es `BatchList` con `BatchBar` (barra fija; "Ignorar" se envía con Intro, "Aprobar" nunca) y el informe del lote, `BatchReportView`, viaja en una cookie. Los sensibles nunca llevan casilla.
- **Lista de "Sigue sin soporte"** (SPEC029, `/admin/revisar/sin-soporte`): `UnsupportedList` con su propia barra e informe. Intro no guarda nada: el servidor exige `op=keep`, que solo envía el botón. "Deshacer" está en el informe y en `UnsupportedKept`, que sigue ahí al volver.
- **Editar en una ventana** (SPEC029 / D6): `EntryEdit`, siempre desde un componente de servidor (no `EntryEditLink`). El formulario se pide al abrir y Radix se descarga con el primer clic. Dentro de `SavedRows`, al guardar no se mueve la página y el resultado sale junto a la fila; cada fila marca su botón con `data-edit={id}`. Sin JS, el enlace va a `/admin/firmware?editar=…`. Una clase con `buttonVariants` va dentro de `cn`, o se pierde el borde.
- **Acciones de una fila** (SPEC031 / RF2, `components/admin/row-actions.tsx`): la página no se mueve y el resultado sale junto a la fila.
  - `RowList` envuelve la lista, con un `stamp` que cambia en cada render del servidor y el `headingId` de su título. Cada fila lleva `data-row={id}` y un `RowNote` al principio y otro al final (`columns` en una tabla). Sus formularios son `RowForm`.
  - La acción sigue siendo la de siempre, con su redirección, y se da de alta en `app/admin/actions/row.ts`. Sin JS funciona como un formulario normal.
  - `data-row-focus` marca a dónde va el foco cuando desaparece la fila de al lado. Nunca a un botón que borra.
- **Alertas** (SPEC026): la lógica está en `lib/alerts-groups.ts` (`buildAlertsView` para `/alertas`, `homeUnits` para la portada) y los componentes, en `components/alerts/`. Un grupo cerrado siempre dice cuántos avisos de riesgo lleva. Las destacadas (máximo 2 por canal) salen también en su día, con `FeaturedMark`. El enlace del título se estira sobre la tarjeta (`StretchedTitle`): nunca se mete un `<details>` dentro de esa zona. Una lista con `Stagger` lleva `key={listKey(…)}`, porque solo anima lo que había al montarse y lo que llegara después quedaría invisible. Una `key` que reinicia la lista no envuelve los filtros: se perdería el foco.
- El panel: `panel-nav.tsx` (isla de cliente con `aria-current`) y `mobile-nav.tsx`, que carga `mobile-nav-sheet.tsx` en diferido.

## Formularios del panel
- **Todo botón que envía** es `SubmitButton` (con `useFormStatus`): spinner, `pendingText` ("Guardando…", "Aprobando…") y desactivado mientras se envía, para que una doble pulsación sea una sola petición. Va **dentro** del `<form>` que envía: `useFormStatus` no ve un formulario enlazado con `form=`.
- Un formulario no anida otro. Si un control pertenece a otro formulario (las casillas del lote de candidatos), se usa el atributo `form=` en el control, no en el botón.
- Nada de `formAction` en botones con `name`: React lo sustituye por `$ACTION_ID`.
- **Confirmación solo para lo que borra datos** (D4): `ConfirmDialog` con `itemLabel` ("el grupo de topics X") y `verb` ("Borrar" o "Quitar"). Por mejora progresiva es un `type="submit"`: sin JS envía directamente, y con JS abre el diálogo y confirma con `requestSubmit(button)`. El servidor **no exige** ninguna casilla `confirm` (CA13 y D6).
- Lo reversible (ignorar candidatos, dejar de seguir un repo, descartar una señal) no pide confirmación, y su botón dice a cuántos elementos afecta.
- Controles repetidos por fila: `aria-label` con el nombre del elemento ("Guardar categoría de owner/repo").

**Estructura del panel (SPEC020)**
- Cinco secciones (`SECTIONS`, en `src/lib/admin/nav.ts`): Inicio, Repos, Firmware, Ajustes y Actividad. Una tarea pendiente nueva va a la bandeja y a una cola; un valor de configuración, a su apartado de Ajustes. No se añaden secciones al menú sin cambiar la spec.
- **Colas** (`/admin/revisar/<cola>`): cada una en su fichero de `components/admin/review/queues/`, con `defineQueue`. Las acciones terminan con `reviewDoneUrl`, `reviewErrorUrl` o `reviewUndoneUrl` (`src/lib/admin/review.ts`). Si una decisión se guarda con un clic, el servidor vuelve a leer la BD y compara la huella de lo mostrado.
- **Ajustes**: campos de `components/admin/settings/fields.tsx`, cada uno con su frase, y lo técnico dentro de `Advanced`. Los formularios llevan `noValidate`. Si el servidor rechaza un valor, `rejectForm` conserva lo escrito y señala el campo.
- Las acciones están en `src/app/admin/actions/`, por áreas. Lo común va en `shared.ts`, **sin** `"use server"`: con él, cada ayuda exportada sería una acción pública.

## El CLI de shadcn
- `shadcn add` puede generar `import { cn } from "cn"` (un paquete externo). Hay que revisar el diff de **cada** componente añadido: imports y dependencias nuevas. El paquete `cn` no puede aparecer nunca.
- Dependencias permitidas (RNF5): `radix-ui`, `class-variance-authority`, `clsx`, `tailwind-merge`, `lucide-react`, `tw-animate-css` y `recharts`. Cualquier otra se anota antes en la spec.
- Detrás del TLS inspeccionado del equipo, el CLI necesita `NODE_EXTRA_CA_CERTS` con los certificados raíz de Windows exportados. Nunca se desactiva la verificación. Copiar el componente a mano también vale.

## Presupuesto de JS
- **Es un presupuesto, no una prohibición** (usuario, 29-12-2026; SPEC025 / D5): se añade JavaScript de cliente si mejora la web de forma clara. No se pide "sin JS nuevo" por defecto.
- **Tope: 177,6 KB de primera carga** en cada ruta (gzip). Medida del 30-12-2026: `/` 176,0 · `/ranking` 172,4 · `/alertas` 170,9 · `/buscar` 154,0 · `/admin/*` 154–156 · `/firmware` 145,7. A la portada solo le quedan 1,6 KB: lo nuevo ahí va en diferido.
- **Cómo se ahorra**: `import()` al primer uso (las sugerencias se cargan al entrar en el campo), componentes de servidor, y **sin `cn` en los de cliente** (`tailwind-merge` suma unos 10 KB: se usan cadenas). También pesan Radix (en diferido), `motion/react` (18,8 KB, solo en rutas con `Stagger` o `HoverLift`) y los iconos de lucide en componentes de cliente. Recharts, siempre en diferido.
- **Medición**: `node scripts/qa/check.mjs --only-build` da la lista por ruta. Suma `firstLoadChunkPaths` de `apps/web/.next/diagnostics/route-bundle-stats.json` con gzip por chunk. Otras formas de medir dan 3 o 4 KB más.
- Todo lo que envía o navega sigue funcionando sin JavaScript donde ya lo hacía (formularios GET nativos).

## Movimiento (SPEC013, D4)
- **Páginas públicas en `src/app/(public)/`** (route group): su `layout.tsx` monta `MotionProvider` (`LazyMotion` con `domAnimation` en diferido y `MotionConfig reducedMotion="user"`), y su `template.tsx` envuelve la página en `<ViewTransition enter="page-enter" exit="page-exit" default="none">` (React 19.3; en Next 16.5 ya no hay `experimental.viewTransition`). Toda página pública nueva va dentro del grupo, y `/admin` no carga Motion.
- **Primitivas** en `src/components/motion/`: `Reveal`, `Stagger`/`StaggerItem`, `HoverLift`, `AnimatedNumber` (tween propio con rAF, copia `sr-only` con el valor final y formato de `src/lib/number-format.ts`), `DrawPath` y `GrowBar`. Usan `animate` de `motion/mini` (WAAPI) y `m` de `motion/react-m`; nada del `animate` numérico ni de `useScroll` en la primera carga.
- **Nada se oculta sin JS**: `MotionScript` (en `<head>`) pone `html[data-motion="on"]` solo si hay JS y no hay movimiento reducido, y el CSS solo oculta `[data-reveal]` bajo ese atributo; si la página no hidrata, todo aparece a los 4 s.
- **Movimiento reducido**: sin reveal, contadores, dibujado ni elevación; las transiciones de página quedan en fundidos (80 + 120 ms). Sin parallax. El ojo de la tormenta de la portada (`.hero-eye`) gira solo con CSS (90 s por vuelta, con `data-motion="on"`), se pausa con su botón (`aria-pressed`) y queda quieto con movimiento reducido.
- Transición de página normal: 90 + 160 ms (`--vt-out`, `--vt-in`). La cabecera lleva `viewTransitionName: "site-header"` para no moverse, y necesita su contenedor `<div className="contents">`: sin él es raíz de la página y `<ViewTransition>` le pisa el nombre con uno propio.
- Con medida: `HoverLift` no se anida (salta), y `Stagger` limita el retraso a 12 elementos.

## Imágenes (SPEC013, D3 y D7)
- **`AppImage`** (`src/components/app-image.tsx`, servidor) con `resolveAppImage` (`src/lib/app-image.ts`): miniatura de YouTube → icono de catálogo (`catalog_apps.image_url`, expuesto en `active_alerts.image_url`) → imagen social de GitHub (`opengraph.githubassets.com/1/<owner>/<repo>`) → portada generada (`AppCover`, de servidor y solo CSS; con una categoría usa su `icon` y su `hue` de la BD, y con `alert` usa el tipo de alerta). Los iconos de categoría salen de una lista cerrada, `CATEGORY_ICONS` en `src/lib/category-icons.ts` (D5 de SPEC016). Una clave desconocida cae en el genérico (`Tag`). Un icono nuevo para categorías se añade a esa lista, y el selector de `/admin/categorias` lo ofrece.
- `RemoteImage` es la única parte cliente: si la imagen falla (`onError`), pone la portada ya renderizada en el servidor. La imagen social responde 200 incluso con repos inexistentes.
- **`images.remotePatterns`** cerrado a `https` en `i.ytimg.com` (`/vi/**`), `opengraph.githubassets.com` y `raw.githubusercontent.com`. Un host nuevo es una decisión de spec.
- En tamaños pequeños (`compact`, 1/1) la imagen social se recorta al avatar del propietario (`crop="avatar"`) y la portada pasa a `iconOnly`.
- Tras una navegación por cliente, `FocusMain` (en `(public)/template.tsx`) lleva el foco a `main#contenido`.
- Caja con `aspect-ratio` fijo (CLS 0), `alt` descriptivo y `sizes` ajustado al tamaño real.

## Accesibilidad mínima (WCAG 2.2 AA)
- Contraste de texto ≥ 4,5:1 (y ≥ 3:1 en texto grande) y de componentes, bordes y anillo de foco ≥ 3:1, **en los dos temas**. Se mide con el navegador: un canvas lee los colores `oklch` calculados.
- **Anillo de foco** (T11): `focus-visible:ring-2 ring-ring`, más `ring-offset-2 ring-offset-background` en botones, badges y enlaces del menú. Las variantes destructivas usan `ring-destructive`, y las casillas `focus-visible:outline-2 outline-offset-2`. Nunca `ring-ring/50`: daba entre 1,8 y 2,9:1.
- **Tokens ajustados por contraste** (no se suben sin medir): `--muted-foreground` claro 0,52 (5,04 sobre `muted`), `--input` claro 0,62 y oscuro 45 % (borde ≥ 3,6:1), y `--ring` 0,45 en claro y 0,75 en oscuro. El botón `outline` lleva `border-input`.
- **Destructivos**: el botón que abre el diálogo es el destructivo "suave" (`variant="destructive"`), y el de confirmar dentro del `AlertDialog` es `destructive-solid` (con `--destructive-foreground`).
- **Saltar al contenido**: lo pone el layout raíz como primer elemento enfocable, y cada página o layout tiene `<main id="contenido" tabIndex={-1}>`. Una pantalla nueva debe mantenerlo.
- Zona táctil de casillas ≥ 24×24 (`size-6`, o `size-5` con etiqueta `min-h-6`).
- Foco visible y no tapado: la barra fija de lote usa `scroll-padding-bottom`. Todo se usa con teclado; diálogos y cajón atrapan el foco, Escape cierra y el foco vuelve al disparador.
- Los estados no dependen solo del color. Se respeta `prefers-reduced-motion`.
- **Sin JS** (D6): el contenido en `Suspense` no se ve (prerender parcial), así que la web necesita JS. Aun así, los formularios siguen siendo nativos.

## Revisión
- Con `next build` + `next start` (nunca solo `next dev`) y Playwright MCP (`mcp__playwright__*`), a 375, 768, 1024 y 1280 px. `scripts/browser.mjs` queda para el login de admin por cookie y las pasadas largas (ver `testing-conventions`).
- Los puertos 3100 y 3101 no se usan. El servidor se para por el puerto (`Get-NetTCPConnection -LocalPort <p> -State Listen` → `Stop-Process`), porque parar solo el pnpm deja el node huérfano.
