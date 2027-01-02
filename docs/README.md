# Índice de specs

Hoja de ruta de Prospero Codex. Cada spec vive en `docs/SPEC00X-nombre/` (ver el método en [`AGENTS.md`](../AGENTS.md)).

**El número es solo un identificador**: se asigna al crear la spec, no cambia y no indica el orden. Lo citan los commits, las migraciones y el código. El orden es el de estas tablas.

Este índice se actualiza en el mismo commit en que una spec se crea, cambia de estado o cambia de turno. El detalle y las dependencias están en cada spec.

Estados: `planned` (prevista, sin redactar) · `draft` (borrador) · `approved` (aprobada) · `in-progress` (en marcha) · `done` (hecha) · `discarded` (descartada; su número no se reutiliza).

## Ahora y siguiente

En orden de trabajo.

| Orden | Spec | Título | Estado | Depende de | Qué aporta |
|---|---|---|---|---|---|
| 1 | [SPEC034](SPEC034-busquedas-recientes/spec.md) | Búsquedas recientes | in-progress | SPEC009, SPEC025 | Las 5 últimas búsquedas del visitante en `/buscar`, guardadas solo en su navegador. |
| 2 | [SPEC027](SPEC027-guia-de-uso/spec.md) | Guía de uso | in-progress | SPEC009, SPEC023, SPEC025, SPEC026, SPEC028 | Página `/guia` que enseña a buscar por firmware y a leer la vigencia, el radar, las alertas y el ranking. |
| 3 | [SPEC018](SPEC018-lanzamiento/spec.md) | Lanzamiento público | draft | SPEC007, SPEC014, SPEC015, SPEC017, SPEC022, SPEC027 | Límite de uso, dominio propio, buscadores, "Acerca de", analítica sin cookies, cabeceras de seguridad y segundo factor en el panel. 0 € más el dominio (~10–15 €/año). |

## Hechas

De la más reciente a la más antigua, según la fecha de cierre.

| Cierre | Spec | Título | Qué aportó |
|---|---|---|---|
| 31-12-2026 | [SPEC035](SPEC035-que-es-cada-alerta/spec.md) | Qué es cada alerta | Una frase en español bajo cada alerta que explica qué es el proyecto, la app o el vídeo. La escribe Gemini en la ingesta y se corrige en el panel. |
| 31-12-2026 | [SPEC033](SPEC033-tipos-de-alerta/spec.md) | Tipos de alerta editables | Guías, HEN y emuladores aparte de las noticias. Los tipos se crean y editan en el panel, y las alertas activas van por días. |
| 30-12-2026 | [SPEC032](SPEC032-senales-utiles/spec.md) | Señales útiles | La cola solo avisa de releases que amplían la matriz, y aplicar una señal nunca quita firmwares. |
| 30-12-2026 | [SPEC031](SPEC031-panel-sin-saltos/spec.md) | Panel sin saltos | Las herramientas se editan en una ventana y se decide en cada fila sin volver arriba ni cambiar de sección. |
| 30-12-2026 | [SPEC029](SPEC029-sin-soporte/spec.md) | Qué revisar cuando sale un firmware | El panel lista las herramientas que no llegan al último firmware: "Sigue sin soporte" en bloque y "Corregir" en una ventana. |
| 30-12-2026 | [SPEC024](SPEC024-lanzador-ingestas/spec.md) | Ingestas puntuales, lanzadas desde Supabase | Supabase lanza las alertas cada hora y GitHub cada 6 h, y el panel avisa si falla. |
| 30-12-2026 | [SPEC030](SPEC030-candidatos-manejables/spec.md) | Candidatos manejables | Los repos de ProsperoStore se siguen solos, el resto entra en la cola desde 50 estrellas y se decide en bloque. Ranking por páginas. |
| 30-12-2026 | [SPEC028](SPEC028-radar-compacto/spec.md) | Radar más compacto | Herramientas por versión en tramos, listas plegadas por categorías, dos estados ("Funciona" y "Por confirmar") y las que no tienen soporte a la vista. |
| 30-12-2026 | [SPEC026](SPEC026-alertas-agrupadas/spec.md) | Alertas agrupadas | Destacadas con un máximo por canal, todas las alertas por días y agrupadas por proyecto, y portada con 5. |
| 30-12-2026 | [SPEC025](SPEC025-buscador-agil/spec.md) | Buscador más ágil | Sugerencias de nombres, filtros al momento e indicador de búsqueda. |
| 30-12-2026 | [SPEC009](SPEC009-preguntas-buscador/spec.md) | Preguntas en el buscador | Buscador por palabras sin IA, que detecta el firmware de la pregunta y enseña lo verificado en el radar. |
| 29-12-2026 | [SPEC023](SPEC023-radar-categorias/spec.md) | Radar con todas las categorías | Todos los repos seguidos entran en el radar, con el firmware leído de todas sus releases. |
| 29-12-2026 | [SPEC022](SPEC022-identidad-cabecera/spec.md) | Identidad y cabecera | Logo, color de marca y cabecera nueva: dirección «La tempestad». |
| 28-12-2026 | [SPEC021](SPEC021-remates-panel/spec.md) | Remates del panel | Cuatro fallos menores y tres mejoras de diseño del panel. |
| 28-12-2026 | [SPEC020](SPEC020-panel-guiado/spec.md) | Panel guiado y simplificado | De diez secciones a cinco, con una bandeja de lo pendiente y revisión de uno en uno. |
| 28-12-2026 | [SPEC017](SPEC017-radar-automatico/spec.md) | Radar alimentado por los repos seguidos | Lo que declara una release aparece en el radar como "sin verificar" y se confirma con un clic. |
| 28-12-2026 | [SPEC016](SPEC016-categorias-editables/spec.md) | Categorías editables y Store | Categorías de repos en la BD, editables desde el panel. |
| 28-12-2026 | [SPEC019](SPEC019-deshacer-aprobacion/spec.md) | Ignorar un candidato aprobado por error | Deshacer una aprobación, con motivo y auditoría. |
| 28-12-2026 | [SPEC014](SPEC014-estado-en-panel/spec.md) | Estado del sistema en el panel | El estado deja de ser público y pasa al inicio del panel. |
| 28-12-2026 | [SPEC015](SPEC015-buscar-orden-filtros/spec.md) | Búsqueda: orden, filtros y releases agrupadas | Orden por relevancia o fecha, filtros en la BD y una tarjeta por repo. |
| 18-12-2026 | [SPEC008](SPEC008-youtube-busqueda/spec.md) | YouTube en la búsqueda | Transcripciones con minuto exacto, dentro del buscador. |
| 18-12-2026 | [SPEC013](SPEC013-rediseno-publico/spec.md) | Rediseño visual de la web pública | Portada como presentación, páginas propias de ranking y radar, imágenes y movimiento. |
| 17-12-2026 | [SPEC007](SPEC007-rag-embeddings/spec.md) | RAG y embeddings | Índice troceado y `/buscar` con fuentes citadas. Los embeddings se retiraron con SPEC009. |
| 17-12-2026 | [SPEC012](SPEC012-sistema-diseno/spec.md) | Sistema de diseño con shadcn/ui | Tema claro y oscuro, componentes, gráficos y revisión de accesibilidad. |
| 16-12-2026 | [SPEC011](SPEC011-panel-firmware/spec.md) | Panel de la matriz de firmware | La matriz y sus señales se editan desde el panel. |
| 16-12-2026 | [SPEC006](SPEC006-panel-admin/spec.md) | Panel de administración | Acceso con usuario, edición de la configuración e historial de cambios. |
| 16-12-2026 | [SPEC005](SPEC005-alertas-scene/spec.md) | Alertas de la scene | Alertas de releases, catálogos homebrew, YouTube y cambios del radar. |
| 16-12-2026 | [SPEC004](SPEC004-radar-firmware/spec.md) | Radar de firmware | Matriz de compatibilidad verificada y selector de firmware. |
| 15-12-2026 | [SPEC003](SPEC003-ranking-apps/spec.md) | Ranking de apps | Score de actividad y "Top apps activas". |
| 15-12-2026 | [SPEC002](SPEC002-ingesta-github/spec.md) | Ingesta de GitHub | Repos seguidos, métricas, README y releases cada 6 h, y descubrimiento de candidatos. |
| 15-12-2026 | [SPEC001](SPEC001-fundacion/spec.md) | Fundación | Monorepo, BD con metadatos de vigencia, CI y despliegue. |

## Descartadas

| Spec | Título | Motivo |
|---|---|---|
| SPEC010 | Fuente X | La API de X es de pago por uso. Descartada por el usuario el 28-12-2026. |

## Pendientes y mantenimiento

- [ ] Cambiar la fuente del último firmware, desde el panel, a la página oficial de Sony (`https://www.playstation.com/en-us/support/hardware/ps5/system-software-info/`) cuando muestre la 26.08-14.42.00. El 16-12-2026 aún mostraba la 14.40.
- [ ] Revisar la matriz de firmware cada 30 días (`stale_after_days`) y cuando aparezcan señales "Pendiente de revisar", desde el panel.

## Ideas sin spec

- Panel: recuperación de contraseña por email (requiere SMTP; ver D7 de SPEC006). El MFA está en SPEC018.
- Panel, defectos menores vistos el 29-12-2026: `/admin/actividad` salta al cargar (el estado del sistema no reserva su altura) y en `/admin/repos` los nombres largos no se parten en el móvil.
- Con la letra al 200 %, el menú de la cabecera desborda a 768 px.
- Panel, defectos menores vistos el 31-12-2026: a 320 px y con la letra al 200 %, "Cerrar sesión" se sale de la pantalla, y las ventanas de edición conservan el fundido con movimiento reducido.
- Firmware: detectar automáticamente la última versión publicada por Sony y proponerla en el panel (ver D3 de SPEC011). Lo detectado desde los repos seguidos es SPEC017.
- Sección de artículos (30-12-2026, idea del usuario), posible spec después del lanzamiento (SPEC018): entradas cortas que expliquen qué significa una novedad (por ejemplo, un firmware nuevo y si conviene actualizar), con un nombre como "Novedades" o "Análisis".
  - Propuesta: ficheros de texto en el repo para empezar, y un editor en el panel solo si se publica a menudo. Cada entrada, con fecha, firmware, fuentes y aviso de antigüedad, y escrita por una persona.
- "¿Dato incorrecto? Avísanos" en cada herramienta (30-12-2026, aceptada por el usuario como idea), posible spec después del lanzamiento (SPEC018): un visitante avisa de que un dato no es correcto (por ejemplo, "ya funciona en 14.42") y el aviso entra como una cola más del panel. No se publica ni cambia la matriz sin que lo decida el administrador. El texto debe dejar claro que se avisa de información equivocada, no de un fallo de la web. Necesita protección contra el spam.
  - Descartado por el usuario (30-12-2026): un foro propio. Exige moderar a diario (enlaces a contenido pirateado), gestionar cuentas y datos personales, y mezclaría opiniones sin comprobar con datos que llevan fecha y fuente.
- Monetización (29-12-2026), después del lanzamiento (SPEC018) y con datos de uso. Orden propuesto: donaciones, canal gratuito de alertas en Telegram o Discord para medir el interés y, si se usa, alertas personalizadas de pago por firmware. Otras vías: API de pago, patrocinio señalado de hardware y afiliación en guías.
  - Descartado: cobrar por la información básica de firmware o por el puesto en el ranking, los anuncios automáticos y los acuerdos con vendedores de juegos, cuentas o consolas modificadas.
  - Por comprobar antes: si el plan gratuito de Vercel admite donaciones, las condiciones de YouTube y Gemini para uso comercial, y las obligaciones fiscales y de identificación del titular.

## Cambios fuera de specs

Fuera de specs (cambios directos acordados): aplicación de migraciones a producción desde GitHub Actions con aprobación manual (job `migrate`).

- Ranking (28-12-2026, a petición del usuario): las sparklines ya no usan la animación de línea de Recharts, que pintaba la línea terminada durante un fotograma antes de dibujarla. Ahora se revelan con un barrido CSS (`.spark-wipe`), que no se aplica con movimiento reducido.
- Ranking (29-12-2026, a petición del usuario): "Cómo se calcula el score" va plegado, porque en el móvil obligaba a hacer mucho scroll antes de ver la lista. La fecha de actualización de los datos queda siempre visible.
- Alertas (29-12-2026, a petición del usuario): se retira el aviso "Las alertas pueden no estar al día". Saltaba a las 3 h sin revisión, y GitHub ejecuta el cron horario solo cada 5–8 h, así que salía casi siempre sin que hubiera ningún fallo. En su lugar, una línea dice que se revisan varias veces al día y cuándo fue la última revisión. Cada alerta sigue mostrando su antigüedad, y las ingestas fallidas o paradas se ven en `/admin`.
