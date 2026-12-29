# Índice de specs

Hoja de ruta de Prospero Codex. Cada spec vive en `docs/SPEC00X-nombre/` (ver el método en [`AGENTS.md`](../AGENTS.md)). Este índice se actualiza cada vez que una spec se crea o cambia de estado.

El orden de las filas es el orden previsto de trabajo (SPEC011 y SPEC012 van detrás de SPEC006, SPEC007 detrás de SPEC012, y desde el 28-12-2026: SPEC015 → SPEC014 → SPEC019 → SPEC016 → SPEC017).

Estados: `planned` (prevista, sin redactar) · `draft` · `approved` · `in-progress` · `done` · `discarded` (descartada; su número no se reutiliza).

| Spec | Título | Estado | Depende de | Qué aporta |
|---|---|---|---|---|
| [SPEC001](SPEC001-fundacion/spec.md) | Fundación | done | — | Monorepo, BD con metadatos de vigencia, CI y despliegue. |
| [SPEC002](SPEC002-ingesta-github/spec.md) | Ingesta de GitHub | done | SPEC001 | Repos seguidos, métricas, README y releases cada 6 h; descubrimiento de candidatos. |
| [SPEC003](SPEC003-ranking-apps/spec.md) | Ranking de apps | done | SPEC002 | Score de actividad y "Top apps activas" en la portada. |
| [SPEC004](SPEC004-radar-firmware/spec.md) | Radar de firmware | done | SPEC001, SPEC002, SPEC003 | Matriz de compatibilidad verificada y selector de firmware. |
| [SPEC005](SPEC005-alertas-scene/spec.md) | Alertas de la scene | done | SPEC002, SPEC004 | Alertas en el dashboard a partir de releases de GitHub, catálogos homebrew (ProsperoStore, `repository.json`), vídeos de YouTube (Data API) y cambios del radar. |
| [SPEC006](SPEC006-panel-admin/spec.md) | Panel de administración | done | SPEC002, SPEC003, SPEC005 | Acceso con usuario y contraseña (Supabase Auth + RLS) y edición visual de candidatos y repos de GitHub, descubrimiento, alertas y pesos del ranking; estado de las ingestas e historial de cambios. `github_repos.yaml` y `alerts.yaml` pasan a la BD. |
| [SPEC011](SPEC011-panel-firmware/spec.md) | Panel de la matriz de firmware | done | SPEC004, SPEC006 | Edición de la matriz de firmware y revisión de señales desde el panel; `firmware_matrix.yaml` pasa a la BD. Va justo después de SPEC006. |
| [SPEC012](SPEC012-sistema-diseno/spec.md) | Sistema de diseño con shadcn/ui | done | SPEC006, SPEC011 | Tema (claro/oscuro con interruptor), componentes shadcn/ui sobre Tailwind, menú lateral en el panel, indicador de guardado en los botones del panel (spinner y botón desactivado mientras se envía, para que no se pulse dos veces), gráficos con los charts de shadcn/ui (sparklines de actividad en el ranking, matriz visual de firmware), badges de estado (Activo/Obsoleto/Alerta), Bento Grid para alertas y tarjetas de vídeo con miniatura, y revisión de usabilidad y accesibilidad. Crea las skills `ui-design-system` y `data-visualization`. |
| [SPEC007](SPEC007-rag-embeddings/spec.md) | RAG y embeddings | done | SPEC002, SPEC005, SPEC006 | Troceado de README, releases y vídeos (con SPEC008, segmentos con timestamp), embeddings con Gemini detrás de una interfaz, búsqueda híbrida (texto + vector) con time-decay y filtro de firmware, buscador público `/buscar` con fuentes citadas (sin respuesta generada), ajustes en el panel y extracción de firmware con LLM de respaldo. Crea la skill `hybrid-rag`. |
| [SPEC008](SPEC008-youtube-busqueda/spec.md) | YouTube en la búsqueda | done | SPEC005, SPEC007 | Transcripciones con timestamp de los vídeos que ya ingiere SPEC005, hechas por Gemini a partir de la URL pública (Flash-Lite, con topes diarios e interruptor en el panel), troceadas por segmento sobre el índice de SPEC007; `/buscar` enlaza al minuto exacto y nunca muestra la transcripción completa. |
| [SPEC013](SPEC013-rediseno-publico/spec.md) | Rediseño visual de la web pública | done | SPEC003, SPEC004, SPEC005, SPEC007, SPEC012 | Portada como presentación (hero, tarjetas de sección y "Qué ofrece"), `/ranking` y `/firmware` propios, iconos de fuente y miniaturas en `/buscar`, imágenes en cascada en el bento (icono de catálogo en `catalog_apps.image_url`, imagen social de GitHub o portada generada) y movimiento con Motion y View Transitions (+40 KB de JS como máximo, con movimiento reducido). Va antes de la web de SPEC008 (T10–T13). |
| [SPEC015](SPEC015-buscar-orden-filtros/spec.md) | Búsqueda: orden, filtros y releases agrupadas | done | SPEC007, SPEC008, SPEC013 | Selector relevancia/más recientes, filtros en la BD (tipo de fuente, fecha, vigencia, repo o canal) y una tarjeta por repo con la release más reciente y las anteriores plegadas. |
| [SPEC014](SPEC014-estado-en-panel/spec.md) | Estado del sistema en el panel | done | SPEC001, SPEC003, SPEC006, SPEC013 | El estado del sistema deja de ser público: se funde en el inicio del panel (`/admin`), `/estado` redirige a `/admin`, la cabecera pública pierde "Estado" y `/api/health` solo responde `ok`/`degraded`/`error` para monitores. Va después de SPEC015. |
| [SPEC019](SPEC019-deshacer-aprobacion/spec.md) | Ignorar un candidato aprobado por error | done | SPEC002, SPEC006, SPEC012 | Acción "Ignorar" en los aprobados de `/admin/candidatos`, con motivo obligatorio. En una transacción auditada, el candidato pasa a ignorado y su repo deja de seguirse. Va después de SPEC014. |
| [SPEC016](SPEC016-categorias-editables/spec.md) | Categorías editables y Store | done | SPEC002, SPEC003, SPEC006, SPEC012, SPEC013 | Categorías de repos en la BD, editables en `/admin/categorias` (etiqueta, icono, tono y palabras clave). La primera nueva es "Store". Sugerencia de categoría en los candidatos, reclasificación auditada de los repos con "store" y consulta de descubrimiento "ps5 store". |
| [SPEC017](SPEC017-radar-automatico/spec.md) | Radar alimentado por los repos seguidos | done | SPEC002, SPEC004, SPEC007, SPEC011, SPEC016 | Los repos seguidos de exploit, HEN o payload aparecen en el radar en cuanto una release declara un rango de firmware, como "Detectado automáticamente, sin verificar". El admin lo confirma en `/admin/firmware` con un clic. |
| [SPEC020](SPEC020-panel-guiado/spec.md) | Panel guiado y simplificado | done | SPEC006, SPEC011, SPEC012, SPEC014, SPEC016, SPEC017, SPEC019 | El panel pasa de diez secciones a cinco. El inicio es una bandeja con lo pendiente, y los candidatos y el firmware se revisan de uno en uno, con la información a la vista y pocos clics. La configuración pura se junta en "Ajustes", por apartados y con lo avanzado plegado (petición del usuario, 28-12-2026). |
| [SPEC021](SPEC021-remates-panel/spec.md) | Remates del panel | done | SPEC007, SPEC011, SPEC020 | Cuatro fallos menores anteriores a SPEC020 (lote de candidatos, señales ocultas al reverificar, página inexistente y aviso de `/buscar`) y tres mejoras de diseño: "Nueva entrada" plegada, matriz en tarjetas y pendientes compactos en el móvil. |
| [SPEC022](SPEC022-identidad-cabecera/spec.md) | Identidad y cabecera | done | SPEC012, SPEC013, SPEC021 | Logo propio, color de marca y cabecera pública nueva, con la portada como una sola pieza de color. Dirección «La tempestad», elegida por el usuario entre tres maquetas (28-12-2026). |
| [SPEC023](SPEC023-radar-categorias/spec.md) | Radar con todas las categorías | done | SPEC002, SPEC011, SPEC016, SPEC017, SPEC020 | Todos los repos seguidos entran en el radar con su categoría, sin "tipo de radar". El firmware se busca en todas las releases, y cuentan también los rangos con solo máximo. |
| [SPEC024](SPEC024-lanzador-ingestas/spec.md) | Ingestas puntuales, lanzadas desde Supabase | in-progress | SPEC002, SPEC005, SPEC014 | Supabase lanza las ingestas a su hora (alertas cada hora, GitHub cada 6 h), porque el programador de GitHub Actions retrasa y se salta ejecuciones. El panel avisa si el lanzador falla. |
| [SPEC009](SPEC009-preguntas-buscador/spec.md) | Preguntas en el buscador | in-progress | SPEC007, SPEC011, SPEC015, SPEC017, SPEC022 | Buscador sin IA: búsqueda por palabras mejorada en Postgres, sin Gemini. Además, `/buscar` aplica a la vista el firmware escrito en la pregunta, muestra encima lo verificado en el radar y da fuentes más variadas. Sustituye al chat con respuesta generada (decisión del usuario, 28-12-2026). Va antes de SPEC018. |
| [SPEC025](SPEC025-buscador-agil/spec.md) | Buscador más ágil | in-progress | SPEC009, SPEC015 | Sugerencias de nombres al escribir, filtros que se aplican al pulsarlos e indicador mientras busca. Sigue funcionando sin JavaScript. |
| [SPEC026](SPEC026-alertas-agrupadas/spec.md) | Alertas agrupadas | approved | SPEC005, SPEC013 | Apps nuevas y releases de un mismo proyecto agrupadas, hasta 8 alertas destacadas y el resto en filas por día. |
| [SPEC027](SPEC027-guia-de-uso/spec.md) | Guía de uso | in-progress | SPEC009, SPEC023, SPEC025, SPEC026 | Página `/guia` que enseña a buscar por firmware y a leer la vigencia, el radar, las alertas y el ranking. Va antes del lanzamiento. |
| SPEC010 | Fuente X | discarded | SPEC005, SPEC006 | Conector de la API de X (de pago por uso) para cuentas curadas. Descartada por el usuario el 28-12-2026. |
| [SPEC018](SPEC018-lanzamiento/spec.md) | Lanzamiento público | draft | SPEC007, SPEC014, SPEC015, SPEC017, SPEC022, SPEC027 | Preparar la web para anunciarla: límite de uso, dominio propio, buscadores e imagen para compartir, página "Acerca de", analítica sin cookies, cabeceras de seguridad y segundo factor en el panel. El coste se mantiene en 0 € más el dominio (~10–15 €/año). Va después de SPEC027. |

## Pendientes y mantenimiento

- [ ] Cambiar la fuente del último firmware (hoy en `firmware_matrix.yaml`; con SPEC011, desde el panel) a la página oficial de Sony (`https://www.playstation.com/en-us/support/hardware/ps5/system-software-info/`) cuando muestre la 26.08-14.42.00. El 16-12-2026 aún mostraba la 14.40.
- [ ] Revisar la matriz de firmware cada 30 días (`stale_after_days`) y cuando aparezcan señales "Pendiente de revisar" (con SPEC011, desde el panel).

- [x] Comprobar en los próximos días que las ejecuciones programadas de `index` completan los embeddings pendientes (el 17-12-2026 quedaban 144 de 536 por la cuota diaria gratuita de Gemini).
  - Completado el 18-12-2026 en el primer `index` tras el reinicio de la cuota (09:00 en Madrid): 243 chunks embebidos sin ningún 429, que son los 150 pendientes de SPEC007 más 93 de transcripción de SPEC008.
  - En producción, `/buscar` da 200 y `/api/search` responde con `degraded: false`.
  - Un día normal de `index` gasta unos 10–20 embeddings y 5–10 llamadas a Flash-Lite.

- [x] Comprobado el 28-12-2026: las ejecuciones programadas de `index` siguen en verde (las 15 últimas), no queda ningún vídeo por transcribir (`tr_pending = 0`) y el gasto del 27-12 fue de unos 64 min de vídeo en 6 llamadas, frente al tope de 120 min/día, sin topes alcanzados ni 429 sin recuperar.


## Ideas sin spec

- Panel: recuperación de contraseña por email (requiere SMTP; ver D7 de SPEC006). El MFA está en SPEC018.
- Panel, defectos menores vistos el 29-12-2026: `/admin/actividad` salta al cargar (el estado del sistema no reserva su altura) y en `/admin/repos` los nombres largos no se parten en el móvil.
- Con la letra al 200 %, el menú de la cabecera desborda a 768 px.
- Firmware: detectar automáticamente la última versión publicada por Sony y proponerla en el panel (ver D3 de SPEC011). Lo detectado desde los repos seguidos es SPEC017.
- Monetización (29-12-2026), después del lanzamiento (SPEC018) y con datos de uso. Orden propuesto: donaciones, canal gratuito de alertas en Telegram o Discord para medir el interés y, si se usa, alertas personalizadas de pago por firmware. Otras vías: API de pago, patrocinio señalado de hardware y afiliación en guías.
  - Descartado: cobrar por la información básica de firmware o por el puesto en el ranking, los anuncios automáticos y los acuerdos con vendedores de juegos, cuentas o consolas modificadas.
  - Por comprobar antes: si el plan gratuito de Vercel admite donaciones, las condiciones de YouTube y Gemini para uso comercial, y las obligaciones fiscales y de identificación del titular.

## Cambios fuera de specs

Fuera de specs (cambios directos acordados): aplicación de migraciones a producción desde GitHub Actions con aprobación manual (job `migrate`).

- Ranking (28-12-2026, a petición del usuario): las sparklines ya no usan la animación de línea de Recharts, que pintaba la línea terminada durante un fotograma antes de dibujarla. Ahora se revelan con un barrido CSS (`.spark-wipe`), que no se aplica con movimiento reducido.
- Ranking (29-12-2026, a petición del usuario): "Cómo se calcula el score" va plegado, porque en el móvil obligaba a hacer mucho scroll antes de ver la lista. La fecha de actualización de los datos queda siempre visible.
- Alertas (29-12-2026, a petición del usuario): se retira el aviso "Las alertas pueden no estar al día". Saltaba a las 3 h sin revisión, y GitHub ejecuta el cron horario solo cada 5–8 h, así que salía casi siempre sin que hubiera ningún fallo. En su lugar, una línea dice que se revisan varias veces al día y cuándo fue la última revisión. Cada alerta sigue mostrando su antigüedad, y las ingestas fallidas o paradas se ven en `/admin`.
