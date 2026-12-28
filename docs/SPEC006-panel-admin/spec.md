# SPEC006 — Panel de administración
Estado: done   ·   Depende de: SPEC002, SPEC003, SPEC005

> **Actualizado por SPEC020** (28-12-2026): el panel pasa de diez secciones a cinco (Inicio, Repos, Firmware, Ajustes y Actividad) y los candidatos se revisan de uno en uno. Las rutas que cita esta spec redirigen a las nuevas.

## Contexto
La configuración de Prospero Codex vive hoy en tres YAML que se cambian por PR: `workers/config/github_repos.yaml` (repos seguidos, ignorados y búsquedas de descubrimiento), `workers/config/alerts.yaml` (ajustes, tipos, canales y catálogos de SPEC005) y `workers/config/firmware_matrix.yaml`. Los pesos del ranking (`score_settings`) solo se cambian con migraciones. La revisión de candidatos se hace editando YAML a mano. Tras SPEC005 hay unos 227 candidatos pendientes en `github_candidates`, casi todos llegados de los catálogos homebrew.

SPEC005 dejó la configuración de alertas en tablas pensadas para un panel (D8 de SPEC005): `alert_settings`, `alert_types`, `youtube_channels`, `catalog_sources` y `alerts.hidden`. Esta spec construye ese panel y hace que la base de datos sea la fuente de verdad.

## Objetivo
Un panel web en `/admin`, con acceso por usuario y contraseña, desde el que el administrador revisa y configura de forma visual y ágil:
- los candidatos y los repos seguidos de GitHub;
- el descubrimiento;
- las alertas;
- los pesos del ranking;
- el estado de las ingestas.

Cada cambio queda registrado en un historial. `github_repos.yaml` y `alerts.yaml` desaparecen.

## Alcance
**Dentro**
- Autenticación con Supabase Auth (email y contraseña), sin registro abierto, y rol admin.
- Escrituras controladas por RLS con el JWT del usuario. La clave `service_role` nunca llega a Vercel.
- Tabla de auditoría con cada cambio hecho desde el panel.
- Migración de `github_repos.yaml` y `alerts.yaml` a tablas, y retirada de los YAML, de `alerts-config-sync` y de sus validadores.
- Lista de dominios prohibidos aplicada también en la BD.
- Secciones del panel: Resumen, Candidatos, Repos seguidos, Descubrimiento, Alertas, Ranking e Historial.
- Alta de canales de YouTube por handle, que el worker resuelve.
- Invalidación de la caché pública al guardar cambios.

**Fuera**
- Matriz de firmware y señales: **SPEC011**. `firmware_matrix.yaml` sigue igual hasta entonces.
- Lanzar workflows desde el panel: solo se muestra su estado, con enlace a GitHub Actions. No se guarda ningún token de GitHub en Vercel.
- Varios roles o permisos por sección: hay un único rol, admin.
- MFA y recuperación de contraseña por email: no hay SMTP. La contraseña se cambia desde el dashboard de Supabase. Quedan como ideas.
- Edición de documentos, catálogos o alertas individuales, salvo ocultar alertas.

## Requisitos funcionales

**RF1 — Autenticación.**
- Supabase Auth con email y contraseña.
- Registro deshabilitado:
  - en local, `enable_signup: false` en `supabase/config.jsonc`;
  - en producción, desde el dashboard de Supabase (lo hace el usuario; queda documentado en el README).
- Contraseña de 12 caracteres como mínimo.
- `/admin/login` es un formulario que funciona sin JS. Ante credenciales incorrectas muestra un mensaje genérico ("Email o contraseña incorrectos"), sin decir cuál de los dos falla.
- Hay botón de cerrar sesión.
- La sesión vive en cookies (`@supabase/ssr`) y `src/proxy.ts` la refresca.

**RF2 — Rol admin.**
- Tabla `admin_users(user_id uuid pk → auth.users on delete cascade, created_at)`.
- Función `public.is_admin()` (`security definer`, `stable`, `search_path` fijo) que devuelve si `auth.uid()` está en `admin_users`. Retirar una fila revoca el acceso al momento, sin esperar a que caduque el JWT.
- El primer admin lo da de alta el usuario: crea el usuario en el dashboard de Supabase y ejecuta un `insert` en el SQL editor. Queda documentado.
- **Acceso a `/admin/*`**:
  - un usuario autenticado que no es admin ve "No tienes acceso al panel" y no puede escribir nada, porque las RLS lo impiden;
  - sin sesión, `/admin/*` redirige (307) a `/admin/login?next=<ruta>`;
  - después del login se vuelve a `next` solo si es una ruta interna de `/admin`.

**RF3 — Escritura con RLS.**
- **Tablas editables**: `github_repos`, `github_candidates`, las de descubrimiento (RF5), `alert_settings`, `alert_types`, `youtube_channels`, `youtube_channel_requests`, `catalog_sources`, `alerts` (solo la columna `hidden`) y `score_settings`.
- Cada tabla tiene policies `to authenticated using (public.is_admin()) with check (public.is_admin())`, con grants por columna donde haga falta.
- `anon` no cambia: solo lectura, como en SPEC001–005.
- Lo que solo ve el admin se concede a `authenticated` tras una policy `is_admin()`:
  - `github_repos.sync_error`;
  - `last_error` de catálogos y canales;
  - `catalog_sources.last_sha`;
  - `ingestion_runs.error`.
- Los workers siguen escribiendo con `DATABASE_URL` (rol `postgres`), sin pasar por las RLS.

**RF4 — Auditoría.**
- Tabla `admin_audit(id bigint identity, at timestamptz, user_id uuid, table_name text, row_key text, action text check (insert|update|delete), before jsonb, after jsonb)`.
- Un trigger genérico `security definer` en cada tabla editable inserta una fila **solo si `auth.uid()` no es null**: lo que cambian los workers no se audita.
- Los `update` que no cambian nada no generan fila.
- Solo el admin puede leer la tabla. Nadie puede modificarla ni borrarla desde la API.

**RF5 — Descubrimiento de GitHub en la BD.** Sustituye a la sección `discovery` de `github_repos.yaml`:
- `github_discovery_settings`, de una sola fila: `max_age_days`, `max_results_per_query`, `min_stars` y `summary_limit`, con los mismos límites que valida hoy `github/config.py`;
- `github_topic_groups`: `name` (kebab-case, pk), `sensitive`, `topics text[]` (no vacío, en minúsculas, con el formato `a` o `a+b`) y `enabled`;
- `github_text_queries`: `id`, `query` (único) y `enabled`.

**RF6 — Repos seguidos e ignorados en la BD.** Sustituye a `tracked` e `ignored` de `github_repos.yaml`:
- **Seguido**: `github_repos.tracked = true`, con su `category`, que ya existe.
- **Ignorado**: `github_candidates.state = 'ignored'`. Columnas nuevas en `github_candidates`: `ignored_reason`, `reviewed_at` y `reviewed_by`.
- **Aprobar** un candidato:
  - crea el repo en `github_repos` (o lo reactiva con `tracked = true`) con la categoría elegida;
  - pone el candidato en `approved`.
- **Dejar de seguir** un repo pone `tracked = false`. Sus documentos siguen la regla de SPEC002: se marcan `deprecated` en la siguiente `github-sync`.
- **Se hace en una función SQL**:
  - las dos operaciones van en una transacción, mediante la función `public.admin_approve_candidate(candidate_id, category)` (`security invoker`, que comprueba `is_admin()`);
  - ignorar en lote usa `public.admin_ignore_candidates(ids uuid[], reason text)`.

**RF7 — Canales de YouTube pendientes.**
- Tabla `youtube_channel_requests(handle pk, name, review_note, requested_at, last_error)`. Las mismas validaciones que en SPEC005: handle `@…` y `review_note` obligatorio.
- `youtube-sync` resuelve las peticiones al empezar, con `YouTubeClient.channel_by_handle`:
  - si el canal existe, inserta la fila en `youtube_channels` y borra la petición;
  - si no existe, anota `last_error` y deja la petición.
- La API key de YouTube sigue solo en GitHub.

**RF8 — Reglas de `config_sync.py` que pasan a triggers.**
- **Catálogos**: si cambian `kind`, `repo` o `path` de un `catalog_sources`, se borran sus `catalog_apps` y se pone `last_sha = null`. Al empezar de cero, las apps de la primera lectura vuelven a marcarse `initial`.
- **Canales**: al borrar un canal de `youtube_channels`, se borran sus documentos (`source_kind = 'youtube'` y `raw->>'channelId'`), y con ellos sus alertas por cascada.
- **Catálogos borrados**: arrastran sus `catalog_apps` y alertas por las FK que ya existen.

**RF9 — Lista legal en la BD.**
- Función SQL `public.banned_domain(url text) returns text` con la misma lista que `workers/src/workers/legal.py::BANNED_DOMAINS`.
- `CHECK` con esa función en las URL que llegan a la portada: `alerts.source_url` y `catalog_apps.source_repo`. Es una segunda barrera por si un worker se equivoca. SPEC011 la usará en las URL de la matriz.
- Lo que se edita en el panel no admite URL libres: `catalog_sources.repo` gana un `CHECK` de formato `owner/name` (siempre GitHub) y `path`, uno de ruta relativa sin `..`.
- Un test de pytest compara la lista de Python con la que devuelve la BD, para que no se desincronicen.

**RF10 — Importación y retirada de los YAML.**
- La migración inserta los valores actuales de los dos YAML con `on conflict do nothing`: descubrimiento, repos seguidos, ajustes y tipos de alerta, canales y catálogos. En producción ya existen (los cargaron las sincronizaciones de SPEC002 y SPEC005) y no cambian. Una BD nueva (reset local, CI) los recibe así.
- **Workers**:
  - `github-sync`: lee los repos seguidos de `github_repos where tracked`.
  - `github-discover`: lee las búsquedas de RF5, y los conocidos (seguidos e ignorados) de la BD.
  - `catalog-sync` y `youtube-sync` (`_known_repos` de `jobs/alerts.py`): también leen los conocidos de la BD.
- **Se retiran**:
  - `github_repos.yaml` y `alerts.yaml`;
  - `github/config.py` y `alerts/config.py`, salvo lo que siga usándose (por ejemplo, `CATEGORIES`, `ALERT_TYPES`);
  - `alerts/config_sync.py`, el job y el workflow `alerts-config-sync`;
  - su paso `--check` en `ci.yml` y sus tests.
- **Matriz de firmware**: `firmware_matrix.yaml` sigue (SPEC011). Su validación "el repo debe estar en `github_repos.yaml`" pasa a comprobarse contra `github_repos` de la BD al sincronizar. `firmware-sync --check` en la CI, sin BD, valida todo lo demás.

**RF11 — Panel: estructura.**
- `/admin` tiene navegación entre secciones y muestra el email del admin y "Cerrar sesión".
- Todo `/admin` es dinámico: nunca se prerenderiza con datos ni se guarda en caché.
- Cada acción es un server action con el cliente de Supabase del usuario, así que mandan las RLS.
- Tras guardar se muestra un mensaje de confirmación o el error en español, nombrando el campo.
- Los formularios funcionan sin JS siempre que sea posible.
- Las acciones destructivas piden confirmación: quitar un canal o un catálogo, o dejar de seguir un repo, avisando de los datos que se borran.

**RF12 — Sección Resumen.**
- Por cada job, la última ejecución: estado, inicio, duración, contadores y error, con enlace a GitHub Actions.
- Contadores de lo pendiente:
  - candidatos pendientes, cuántos sensibles;
  - canales pendientes de resolver;
  - fuentes con `last_error`;
  - repos con `sync_error`.

**RF13 — Sección Candidatos.**
- Filtro por estado (`pending` por defecto, `approved`, `ignored`) y búsqueda por nombre.
- Orden: los sensibles primero y luego por estrellas, de más a menos.
- **Cada candidato muestra**:
  - repo con enlace a GitHub, descripción, estrellas y último push;
  - topics y `matched_by` (búsqueda, `catalog:<id>` o `youtube:<handle>`);
  - el aviso "sensible" en texto.
- **Acciones**:
  - "Aprobar" con selector de categoría;
  - "Ignorar" con motivo;
  - selección múltiple para ignorar en lote.
- Antes de aprobar un candidato sensible se recuerda revisar que no enlace juegos ni PKGs (regla 5).
- Paginación de 50 en 50.

**RF14 — Sección Repos seguidos.** Lista de repos con `tracked`, con categoría, estrellas, última sincronización y `sync_error`. Acciones: cambiar la categoría y dejar de seguir.

**RF15 — Sección Descubrimiento.** Edición de los ajustes, los grupos de topics (crear, editar, activar o desactivar, borrar) y las búsquedas de texto.

**RF16 — Sección Alertas.**
- **Ajustes**: `alert_ttl_days`, `half_life_hours`, `first_run_days`, `youtube_max_results`, `release_alert_categories`, `ps5_terms` y `other_platform_terms`.
- **Tipos**: etiqueta, peso, keywords (una por línea) y activado.
- **Canales**:
  - lista con `last_video_at` y `last_error`;
  - activar o desactivar y quitar;
  - alta por handle (va a RF7) y lista de peticiones pendientes con su error.
- **Catálogos**: crear, editar, activar o desactivar y quitar; `last_error` visible.
- **Alertas activas**: la misma lista que la portada, con "Ocultar" y "Mostrar".

**RF17 — Sección Ranking.**
- Edición de `score_settings` (pesos, vida media de la recencia, factor de fallback y ventana de tendencia).
- La suma de pesos = 1 se valida en el formulario y la BD la impone con el `CHECK` que ya existe.

**RF18 — Sección Historial.** `admin_audit` paginado (50 por página), filtrable por tabla, con quién, cuándo, la acción y la diferencia entre antes y después de cada campo.

**RF19 — Caché pública.**
- Los cargadores públicos (`get-ranking.ts`, `get-alerts.ts` y `get-radar.ts`) se etiquetan con `cacheTag`.
- Cada server action invalida las etiquetas afectadas: pesos → ranking; alertas → alertas.
- Un cambio se ve en la portada en la siguiente carga, sin esperar a que caduque la caché.

## Requisitos no funcionales
- **Seguridad**:
  - Ni `service_role` ni ningún secreto nuevo en Vercel. Solo `SUPABASE_URL` y `SUPABASE_ANON_KEY`, que ya existen.
  - Toda escritura pasa por las RLS.
  - Las cookies de sesión son `httpOnly`, `secure` y `sameSite=lax`, valores por defecto de `@supabase/ssr`.
  - Los server actions comprueban la sesión además de las RLS.
  - `next` después del login solo admite rutas `/admin…`, sin redirecciones abiertas.
- **Coste 0**: Supabase Auth del plan gratuito, sin SMTP ni servicios nuevos.
- **Compatibilidad hacia atrás**: la migración solo añade (tablas, columnas, funciones, policies y triggers).
- **Despliegue en dos pasos**:
  1. migración y workers que leen de la BD;
  2. la web.

  Los YAML se borran en el commit de workers, una vez la migración ha cargado sus datos.
- **Accesibilidad**: etiquetas visibles, estados en texto (nunca solo color), foco visible y navegación por teclado, como en el resto de la web.
- **Next 16**: antes de escribir el código de auth, proxy, server actions y `cacheTag`, se leen sus guías en `node_modules/next/dist/docs/`.
- **Tests sin red**, como en las specs anteriores.

## Modelo de datos / contratos
- **Nuevas tablas**: `admin_users`, `admin_audit`, `github_discovery_settings`, `github_topic_groups`, `github_text_queries` y `youtube_channel_requests`.
- **Columnas nuevas** en `github_candidates`: `ignored_reason`, `reviewed_at` y `reviewed_by`.
- **Funciones**: `is_admin()`, `banned_domain(url)`, `admin_approve_candidate(candidate_id, category)`, `admin_ignore_candidates(ids, reason)` y el trigger genérico de auditoría.
- **Triggers**: auditoría en las tablas de RF3; reinicio de catálogo (RF8); borrado de los documentos de un canal (RF8); `updated_at` en las tablas nuevas.
- **Configuración**: `supabase/config.jsonc` con `enable_signup: false` y `minimum_password_length: 12`.
- **Web**: dependencia nueva `@supabase/ssr`. Rutas `/admin`, `/admin/login`, `/admin/candidatos`, `/admin/repos`, `/admin/descubrimiento`, `/admin/alertas`, `/admin/ranking` y `/admin/historial`.

## Criterios de aceptación
- **CA1** pgTAP, RLS:
  - `anon` no puede escribir en ninguna tabla de RF3;
  - un `authenticated` que no está en `admin_users` tampoco puede escribir, ni leer `admin_audit` ni las columnas de error;
  - un admin sí puede.
  - Probado con `set local role` y `request.jwt.claims`.
- **CA2** pgTAP, auditoría:
  - un cambio de un admin crea una fila en `admin_audit` con `before`/`after` correctos;
  - un cambio sin `auth.uid()` (worker) no la crea;
  - un `update` sin cambios no la crea;
  - nadie puede borrar ni modificar `admin_audit` desde la API.
- **CA3** pgTAP, funciones y triggers:
  - `admin_approve_candidate` crea o reactiva el repo y marca el candidato, y falla si no eres admin;
  - `admin_ignore_candidates` guarda el motivo;
  - cambiar el repo de un catálogo borra sus apps y su `last_sha`;
  - borrar un canal borra sus documentos y sus alertas;
  - `banned_domain` detecta los dominios y sus subdominios; una alerta con `source_url` prohibido se rechaza;
  - un `catalog_sources` con un repo que no es `owner/name` o con una ruta con `..` se rechaza.
- **CA4** pytest:
  - `github-sync`, `github-discover`, `catalog-sync` y `youtube-sync` leen la configuración de la BD y se comportan igual que con los YAML;
  - las listas de dominios prohibidos de Python y SQL son idénticas.
- **CA5** pytest: `youtube-sync` resuelve una petición pendiente (fixture con respx), la mueve a `youtube_channels` y anota el error si el handle no existe.
- **CA6** Retirada: no quedan `github_repos.yaml`, `alerts.yaml`, `alerts-config-sync` ni referencias a ellos en el código, los workflows o la CI. `firmware-sync --check` sigue en verde en la CI.
- **CA7** vitest:
  - validación de cada formulario, con errores que nombran el campo, y la suma de pesos = 1;
  - saneado de `next` (solo `/admin…`);
  - decisión de acceso: sin sesión → login; no admin → sin acceso; admin → pasa.
- **CA8** Con `next build` + `next start` y la BD local:
  - `/admin` sin sesión → 307 a `/admin/login?next=/admin`;
  - un login fallido muestra el mensaje genérico;
  - con sesión de admin:
    - aprobar un candidato lo deja seguido;
    - cambiar un peso del ranking cambia el orden de la portada en la siguiente carga;
    - ocultar una alerta la quita de la portada;
    - cada cosa aparece en Historial;
  - con un usuario no admin: "No tienes acceso al panel".
- **CA9** Producción, tras el despliegue en dos pasos:
  - registro deshabilitado en Supabase y admin creado;
  - `ingest-github` e `ingest-alerts` en verde leyendo de la BD;
  - el panel de Vercel permite entrar y revisar candidatos.

## Preguntas abiertas
Ninguna.

## Decisiones
- **D1 — Supabase Auth + RLS.** Las escrituras van con el JWT del usuario y las controla la BD. Se descarta usar `service_role` en server actions: esa clave lo puede todo y quedaría en Vercel.
- **D2 — Rol por tabla `admin_users`.** Se prefiere a un claim en `app_metadata`: revocar tiene efecto inmediato y no depende de que caduque el JWT.
- **D3 — La BD manda y el historial va en `admin_audit`.** Los YAML se retiran. El historial de git de la configuración se sustituye por la auditoría.
- **D4 — Alcance dividido.** La matriz de firmware y sus señales van en SPEC011 (`planned`), justo después de esta spec, sin renumerar SPEC007–010.
- **D5 — Ingestas: solo estado.** Sin botones para lanzar workflows, así que no hace falta ningún token de GitHub en Vercel.
- **D6 — Canales resueltos por el worker.** El panel guarda el handle y `youtube-sync` lo resuelve como mucho en 1 h. La API key de YouTube sigue solo en GitHub.
- **D7 — Sin recuperación de contraseña por email.** No hay SMTP (coste 0). La contraseña se cambia desde el dashboard de Supabase.
