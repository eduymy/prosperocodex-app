# Índice de specs

Hoja de ruta de Prospero Codex. Cada spec vive en `docs/SPEC00X-nombre/` (ver el método en [`AGENTS.md`](../AGENTS.md)). Este índice se actualiza cada vez que una spec se crea o cambia de estado.

El orden de las filas es el orden previsto de trabajo (SPEC011 y SPEC012 van detrás de SPEC006, y SPEC007 detrás de SPEC012).

Estados: `planned` (prevista, sin redactar) · `draft` · `approved` · `in-progress` · `done`.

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
| [SPEC008](SPEC008-youtube-busqueda/spec.md) | YouTube en la búsqueda | approved | SPEC005, SPEC007 | Transcripciones con timestamp de los vídeos que ya ingiere SPEC005, hechas por Gemini a partir de la URL pública (Flash-Lite, con topes diarios e interruptor en el panel), troceadas por segmento sobre el índice de SPEC007; `/buscar` enlaza al minuto exacto y nunca muestra la transcripción completa. |
| [SPEC013](SPEC013-rediseno-publico/spec.md) | Rediseño visual de la web pública | done | SPEC003, SPEC004, SPEC005, SPEC007, SPEC012 | Portada como presentación (hero, tarjetas de sección y "Qué ofrece"), `/ranking` y `/firmware` propios, iconos de fuente y miniaturas en `/buscar`, imágenes en cascada en el bento (icono de catálogo en `catalog_apps.image_url`, imagen social de GitHub o portada generada) y movimiento con Motion y View Transitions (+40 KB de JS como máximo, con movimiento reducido). Va antes de la web de SPEC008 (T10–T13). |
| [SPEC014](SPEC014-estado-en-panel/spec.md) | Estado del sistema en el panel | draft | SPEC001, SPEC003, SPEC006, SPEC013 | El estado del sistema deja de ser público: se funde en el inicio del panel (`/admin`), `/estado` redirige a `/admin`, la cabecera pública pierde "Estado" y `/api/health` solo responde `ok`/`degraded`/`error` para monitores. Va después de SPEC008. |
| [SPEC015](SPEC015-buscar-orden-filtros/spec.md) | Búsqueda: orden, filtros y releases agrupadas | draft | SPEC007, SPEC008, SPEC013 | Selector relevancia/más recientes, filtros en la BD (tipo de fuente, fecha, vigencia, repo o canal) y una tarjeta por repo con la release más reciente y las anteriores plegadas. |
| SPEC009 | Chat a dos columnas | planned | SPEC007, SPEC008 | Respuesta con fuentes citadas a la izquierda y vídeos relacionados a la derecha. |
| SPEC010 | Fuente X | planned | SPEC005, SPEC006 | Conector de la API de X (de pago por uso) para cuentas curadas. Condicionada a decidir el gasto en créditos. |

## Pendientes y mantenimiento

- [ ] Cambiar la fuente del último firmware (hoy en `firmware_matrix.yaml`; con SPEC011, desde el panel) a la página oficial de Sony (`https://www.playstation.com/en-us/support/hardware/ps5/system-software-info/`) cuando muestre la 26.08-14.42.00. El 16-12-2026 aún mostraba la 14.40.
- [ ] Revisar la matriz de firmware cada 30 días (`stale_after_days`) y cuando aparezcan señales "Pendiente de revisar" (con SPEC011, desde el panel).

- [x] Comprobar en los próximos días que las ejecuciones programadas de `index` completan los embeddings pendientes (el 17-12-2026 quedaban 144 de 536 por la cuota diaria gratuita de Gemini).
  - Completado el 18-12-2026 en el primer `index` tras el reinicio de la cuota (09:00 en Madrid): 243 chunks embebidos sin ningún 429, que son los 150 pendientes de SPEC007 más 93 de transcripción de SPEC008.
  - En producción, `/buscar` da 200 y `/api/search` responde con `degraded: false`.
  - Un día normal de `index` gasta unos 10–20 embeddings y 5–10 llamadas a Flash-Lite.

## Ideas sin spec

- Guía de uso: un recorrido o una guía que enseñe a usar la herramienta (buscar con firmware, leer la vigencia, alertas y radar). Se enlaza desde el bloque "Qué ofrece" de la portada (D6 de SPEC013).
- Discord: solo con un bot invitado por los administradores de cada servidor (ver D9 de SPEC005).
- Panel: MFA y recuperación de contraseña por email (requiere SMTP; ver D7 de SPEC006).
- Firmware: detectar automáticamente la última versión publicada por Sony y proponerla en el panel (ver D3 de SPEC011).
- Gitea/Forgejo (Codeberg…): conector de releases cuando aparezca un proyecto relevante fuera de GitHub (ver D13 de SPEC005).

## Cambios fuera de specs

Fuera de specs (cambios directos acordados): aplicación de migraciones a producción desde GitHub Actions con aprobación manual (job `migrate`).
