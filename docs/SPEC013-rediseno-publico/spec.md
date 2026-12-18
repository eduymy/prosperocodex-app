# SPEC013 — Rediseño visual de la web pública
Estado: approved   ·   Depende de: SPEC003, SPEC004, SPEC005, SPEC007, SPEC012

## Contexto
SPEC012 dio a la web un sistema de diseño (shadcn/ui, tema claro y oscuro, badges y bento de alertas). La revisión del 18-12-2026, con capturas de producción, encontró estos problemas:

- **Portada caótica.** Mezcla buscador, 5 alertas, el radar de firmware y el ranking completo (12 filas con sparklines), unos 2400 px de alto. El ranking y el radar **solo existen en la portada**: no hay `/ranking` ni índice de `/firmware`, y la cabecera solo enlaza Inicio, Buscar, Alertas y Estado.
- **`/buscar` monótono.**
  - GitHub y YouTube se distinguen solo por una pastilla gris con texto.
  - Todos los resultados son tarjetas iguales.
  - El mismo README aparece dos veces seguidas (`max_chunks_per_doc = 2`).
- **Bento de alertas desequilibrado.** Los vídeos llevan miniatura, pero las apps de GitHub y ProsperoStore son cajas blancas con mucho hueco vacío.
  - Los catálogos ya traen `icon_url`, pero `catalogs/parsers.py` lo descarta.
  - La única imagen remota que se usa es `i.ytimg.com`.
- **Sin movimiento.** No hay transiciones entre páginas, apariciones ni hover con profundidad, y el conjunto se percibe estático y poco atractivo.

## Objetivo
Una web pública más clara y más atractiva:
- la portada presenta la herramienta y lleva a cada sección;
- cada sección vive en su página;
- las fuentes se reconocen de un vistazo;
- las tarjetas tienen imagen;
- hay movimiento con intención, sin romper la accesibilidad, el funcionamiento con formularios nativos ni las reglas de dominio (fuente y fecha en cada cita, solo contenido legal).

## Decisiones tomadas
- **D1 — Portada.** Hero con la presentación y el buscador, seguido de tarjetas de sección (Buscar, Alertas, Ranking, Radar), cada una con un adelanto mínimo:
  - Buscar: la caja y ejemplos de consulta;
  - Alertas: las 3 más importantes;
  - Ranking: el top 3;
  - Radar: el selector de firmware y el último firmware publicado.
  
  Debajo, un bloque **"Qué ofrece Prospero Codex"** que presenta las capacidades: fuentes con fecha y firmware, vigencia, radar verificado, alertas y ranking por actividad. Lo que hoy vive en la portada se va a su página.
- **D2 — Secciones propias.**
  - `/ranking`: el ranking completo con filtros por categoría, sparklines y la explicación del score.
  - `/firmware`: el índice del radar, con el selector, el último firmware y un resumen de la matriz. `/firmware/[version]` ya existe.
  - La cabecera enlaza Inicio, Buscar, Alertas, Ranking, Radar y Estado. En móvil, con el cajón que ya existe.
- **D3 — Imágenes de las apps (cascada).** Para cada tarjeta de app, en el bento y en el ranking:
  1. el icono del catálogo (`icon_url`), si existe y su host está en la lista permitida;
  2. si no, la imagen social pública del repo de GitHub (`opengraph.githubassets.com/<hash>/<owner>/<repo>`);
  3. si no hay ninguna, una **portada generada**: degradado del color de la categoría, su icono y el nombre de la app, en CSS o SVG y sin red.
  
  Las imágenes remotas pasan por `next/image`, con `remotePatterns` cerrados a los hosts permitidos.
- **D4 — Movimiento rico con librería.** Se usa **Motion** (`motion/react`) para:
  - aparición escalonada de tarjetas y listas;
  - contadores animados en las cifras;
  - sparklines y barras de score que se dibujan al entrar;
  - parallax o fondo animado en el hero;
  - hover con elevación.
  
  Además, transiciones entre páginas con la View Transitions API (`<ViewTransition>` de React y `experimental.viewTransition` de Next 16).

  Siempre se respeta `prefers-reduced-motion`: sin parallax, sin contadores animados y transiciones reducidas a un fundido. El contenido y las cifras finales salen en el HTML del servidor, así que la animación solo decora.
- **D5 — Orden.** Esta spec se aprueba ahora y se implementa cuando SPEC008 termine su parte de BD y workers (T1–T9). La parte web de SPEC008 (T10–T13: resultado de vídeo en `/buscar` y panel) se hace **sobre** el diseño nuevo de `/buscar`, después de esta spec.
- **D6 — Guía de uso.** Queda fuera. Se apunta en `docs/README.md` como idea, para una spec futura con una guía o un recorrido que enseñe a usar la herramienta. El bloque "Qué ofrece" de D1 deja un hueco para enlazarla.

## Alcance
**Dentro**
- Portada nueva (D1), `/ranking` y `/firmware` (D2), y la cabecera con las seis secciones.
- `/buscar`:
  - iconos de marca de GitHub y YouTube;
  - acento de color por fuente;
  - miniatura en los resultados de vídeo;
  - fragmentos del mismo documento agrupados en una sola tarjeta;
  - jerarquía visual del resultado: título, fuente, fecha, firmware y fragmento.
- Bento de alertas: imágenes en cascada (D3) y tarjetas equilibradas, sin cajas vacías.
- Datos e ingesta: la migración de `catalog_apps.image_url` (D9) y que el sync de catálogos rellene esa columna desde `catalogs/parsers.py`.
- Movimiento (D4) en las páginas públicas.
- Actualización de las skills `ui-design-system` y `data-visualization` (Motion, View Transitions, imágenes remotas, portadas generadas y movimiento reducido).

**Fuera**
- El panel `/admin`: sigue como lo dejó SPEC012.
- La guía de uso (D6).
- Cambios en la lógica del ranking, de la búsqueda o en las reglas de dominio. Del modelo de datos solo cambia `image_url` (D9).
- Resultados de transcripción en `/buscar`: son de SPEC008 (T10–T13), que se hace después y encima de esta.
- Ilustraciones o fotos de stock: solo degradados, patrones, iconos y las imágenes de las fuentes.

## Requisitos funcionales
**RF1 — Portada.** Según D1:
- Hero:
  - título, una frase de valor y el buscador, que es un formulario GET a `/buscar`, como hoy;
  - un fondo visual animado (degradado o patrón) que se queda quieto con movimiento reducido.
- Tarjetas de sección con adelanto y enlace "Ver todo".
- Bloque "Qué ofrece".
- Pie con el estado del sistema.
- La portada no repite el ranking completo ni la lista de alertas.

**RF2 — `/ranking`.**
- El ranking actual de la portada (filtros por categoría, score, estrellas, commits, sparklines, última release) con imagen por app (D3).
- Una explicación breve de cómo se calcula el score: pesos leídos de la BD y "actualizado hace…".
- La URL lleva el filtro (`?categoria=`), para poder compartirla.

**RF3 — `/firmware`.**
- Selector de firmware, último firmware publicado por Sony y resumen visual de la matriz: cuántas apps hay verificadas por rango.
- Enlaces a `/firmware/[version]`.
- Es la sección "Radar" de la cabecera.

**RF4 — `/buscar`.**
- Cada resultado lleva el **icono de marca** de su fuente (GitHub o YouTube; marcas en SVG de dominio público, por ejemplo Simple Icons, CC0) y un acento de color por fuente que cumple el contraste.
- Los resultados de vídeo llevan su miniatura (`i.ytimg.com`).
- Los fragmentos del mismo documento se agrupan en una tarjeta con sus fragmentos. El orden lo da el mejor fragmento.
- Siguen igual:
  - fuente enlazada, fechas, rango de firmware ("estimado por IA"), badge de estado y avisos;
  - el formulario GET nativo.

**RF5 — Bento de alertas.**
- Cada tarjeta tiene imagen o portada, según D3: vídeo → miniatura; app → cascada.
- El bento no deja cajas con hueco vacío: la altura y el tamaño de cada tarjeta dependen de que tenga imagen y de su importancia.
- Los badges, la fuente, la fecha y el firmware no cambian.

**RF6 — Movimiento.** Según D4, en todas las páginas públicas:
- transición entre páginas;
- aparición escalonada;
- hover con elevación;
- contadores y gráficos que se animan al entrar.

Requisitos:
- Con `prefers-reduced-motion: reduce`, nada se desplaza ni hace parallax: como mucho, fundidos.
- La animación nunca oculta contenido. Sin JS o con movimiento reducido no hay nada animado oculto. Se mantiene el límite aceptado en D6 de SPEC012: lo que va dentro de `Suspense` (PPR) necesita JS para mostrarse, y la web pública necesita JS. Esta spec no lo empeora. Aclarado el 18-12-2026 en T6.
- Nada se mueve solo durante más de 5 s, salvo el fondo del hero, que se puede pausar. Así se cumple WCAG 2.2.2.

**RF7 — Imágenes remotas.**
- `next/image` con `remotePatterns` limitados a `i.ytimg.com`, `opengraph.githubassets.com` y `raw.githubusercontent.com` (D7).
- Si una imagen falla al cargar, se muestra la portada generada.
- Siempre con `alt` descriptivo y dimensiones fijas, para no mover el layout (CLS).

## Requisitos no funcionales
- **Presupuesto de JS** (cambia RNF1 de SPEC012 para las páginas públicas): como mucho +40 KB gzip en la primera carga (D8). Se mide con el mismo método que SPEC012 y la tabla de antes y después se anota en `tasks.md`.
- **Rendimiento visual.** Sin saltos de layout por las imágenes (dimensiones fijas) y LCP de la portada sin empeorar respecto a hoy, medido en local con `next start`.
- **Accesibilidad.** La pasada de `ux-design` sigue los criterios de SPEC012: contraste de los acentos por fuente en claro y en oscuro, foco visible, teclado y movimiento reducido.
- **Formularios nativos.** El buscador, los filtros del ranking y el selector de firmware siguen funcionando como formularios GET o enlaces.
- **Legal.** Solo imágenes públicas de las fuentes (miniaturas de YouTube, imagen social de GitHub e iconos de catálogo) y marcas usadas para identificar la fuente.

## Modelo de datos / contratos
- Migración nueva: `catalog_apps.image_url text` (nullable), con CHECK `image_url is null or image_url like 'https://raw.githubusercontent.com/%'` y `grant select (image_url)` a `anon` y `authenticated` (D9).
- `catalogs/parsers.py` deja de descartar `icon_url` (ProsperoStore) e `icon_key`/`icons_url` (Payload Manager). Resuelve la URL y la guarda en `catalog_apps.image_url`, en el mismo upsert del sync, solo si es `https` en `raw.githubusercontent.com`.
- La vista `active_alerts` añade `image_url` al final de sus columnas, con un `left join catalog_apps` por `alerts.catalog_app_id`. Las alertas de catálogo no tienen documento.

## Criterios de aceptación
- **CA1** — La portada tiene hero con buscador, cuatro tarjetas de sección con adelanto y el bloque "Qué ofrece", y no repite el ranking completo ni la lista de alertas. La cabecera enlaza las seis secciones, también en móvil (script de navegador sobre `next start`).
- **CA2** — `/ranking` muestra el ranking completo con filtros en la URL, imagen por app y explicación del score. `/firmware` muestra el selector, el último firmware y el resumen de la matriz. Las dos responden 200 y las rutas que no existen siguen dando 404 (`next build` + `next start`).
- **CA3** — `/buscar` muestra el icono de marca de cada fuente, la miniatura en los vídeos y agrupa los fragmentos del mismo documento. El contrato de `/api/search` no cambia (vitest + navegador).
- **CA4** — El bento de alertas no tiene tarjetas sin imagen ni portada. La cascada D3 funciona en sus tres niveles, y el fallo de una imagen remota muestra la portada generada (vitest de la lógica de la cascada + navegador).
- **CA5** — Los catálogos guardan `catalog_apps.image_url` solo si es `https` en `raw.githubusercontent.com`. El CHECK rechaza cualquier otro host, y `anon` la lee directamente y a través de `active_alerts` (pytest con fixtures + pgTAP).
- **CA6** — Con `prefers-reduced-motion: reduce` no hay parallax ni desplazamientos. Sin JS, la animación no oculta nada que fuera visible antes de SPEC013, con el límite de `Suspense` de D6 de SPEC012 (navegador con emulación de movimiento reducido y con JS desactivado).
- **CA7** — Presupuesto de JS (D8, +40 KB) cumplido y medido, con la tabla en `tasks.md`.
- **CA8** — Pasada de `ux-design` sobre todas las páginas públicas, en claro y oscuro, a 375, 768 y 1366 px: contraste, foco, teclado, CLS sin saltos y movimiento reducido.
- **CA9** — Producción: las páginas nuevas y rediseñadas en Vercel, con las imágenes remotas cargando y respuestas 200/404 correctas.
- **CA10** — Skills `ui-design-system` y `data-visualization` actualizadas, y la idea de la guía de uso apuntada en `docs/README.md`.

## Preguntas abiertas
Resueltas (18-12-2026):
- **P1 — Presupuesto de JS (D8).** Las páginas públicas pueden crecer hasta **+40 KB gzip** en la primera carga sobre la línea base de SPEC012 (137,6 KB), lo que permite Motion completo. Se mide con el método de SPEC012 y, si se pasa, se para y se consulta. Las rutas con Recharts conservan su carga diferida (D7 de SPEC012). El panel no cambia (+20 KB).
- **P2 — Columna propia para la imagen (D9).** Migración compatible hacia atrás:
  - columna `catalog_apps.image_url text` (nullable), con un CHECK que solo admite `https://raw.githubusercontent.com/…`, concedida a `anon` para lectura y expuesta en `active_alerts`;
  - corregido el 18-12-2026 (antes decía `documents.image_url`): las apps de los catálogos no son documentos, viven en `catalog_apps` y sus alertas enlazan por `alerts.catalog_app_id`. Decisión del usuario;
  - la ingesta de catálogos la rellena con el icono resuelto (`icon_url` de ProsperoStore, o `icons_url` + `icon_key` de Payload Manager);
  - la web la lee en el bento, el ranking y la búsqueda.
  
  Despliegue en dos pasos: primero la migración y los workers, después la web.
- **P3 — Hosts de iconos (D7).** Revisado el 18-12-2026 en los catálogos reales:
  - ProsperoStore: 38 de 40 fichas tienen `icon_url` en `raw.githubusercontent.com` y 2 lo tienen a `null`.
  - Payload Manager: `icons_url` es un `icons.json` relativo al repo, con `icon_key` por payload. Corregido en T2 el 18-12-2026: sus valores son data URIs en base64 (`data:image/png;base64,…`), no URLs. Por eso sus apps quedan con `image_url` NULL y usan la cascada D3. El sync resolvería una ruta relativa o una URL absoluta si un catálogo futuro las usara.
  - Por tanto, el único host de iconos permitido es `raw.githubusercontent.com`.
