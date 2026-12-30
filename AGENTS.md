# AGENTS.md — Prospero Codex

Base de conocimiento **viva** de la scene de PS5 (jailbreak, homebrew, firmware). Ingesta continua desde GitHub, catálogos homebrew y YouTube + buscador por palabras (sin IA) con **control estricto de vigencia temporal**. La regla central es que un dato sin fecha ni rango de firmware no vale nada.

## Metodología: Spec-Driven Development (SDD)

No se escribe código sin una spec aprobada.

```
docs/
  SPEC001-nombre-corto/
    spec.md    # QUÉ y POR QUÉ (se escribe primero y se aprueba)
    tasks.md   # CÓMO: tareas atómicas derivadas de spec.md (se crea después)
```

**Flujo**
1. **Spec**: crear `docs/SPEC00X-kebab-case/spec.md` con la plantilla de abajo. Estado `draft`.
2. **Revisión**: el humano aprueba y el estado pasa a `approved`. Las dudas abiertas se resuelven antes de seguir.
3. **Tasks**: generar `tasks.md` a partir de la spec. Cada tarea es pequeña, verificable y referencia el criterio de aceptación que cubre.
4. **Implementación**: una tarea cada vez. Se marca `[x]` al terminar, con tests en verde.
5. **Cierre**: todos los criterios cumplidos y estado `done`. Si cambia el alcance, **se edita la spec primero** y el código después.

Numeración correlativa (`SPEC001`, `SPEC002`…), sin reutilizar números. Una spec puede declarar dependencias de otras.

**Índice**: [`docs/README.md`](docs/README.md) lista todas las specs, también las previstas (`planned`): arriba lo que toca, en orden de trabajo, y debajo lo hecho, por fecha de cierre. El número de una spec es un identificador, no un orden. Se actualiza en el mismo commit en que una spec se crea o cambia de estado.

### Plantilla `spec.md`
```markdown
# SPEC00X — Título
Estado: draft | approved | in-progress | done   ·   Depende de: SPEC00Y

## Contexto
## Objetivo
## Alcance (dentro / fuera)
## Requisitos funcionales
## Requisitos no funcionales
## Modelo de datos / contratos (si aplica)
## Criterios de aceptación   <!-- verificables, numerados: CA1, CA2… -->
## Preguntas abiertas
```

### Plantilla `tasks.md`
```markdown
# Tasks — SPEC00X
- [ ] T1 — Descripción (cubre CA1)
- [ ] T2 — …
```

## Agentes: orquestador y especialistas

La sesión principal (Opus) **orquesta**: redacta y mantiene las specs y los `tasks.md`, reparte las tareas, revisa lo que entregan los agentes, ejecuta la verificación completa, habla con el humano y hace los commits, los push y el despliegue. Los especialistas están en `.claude/agents/` (modelo Sonnet):

| Agente | Ámbito |
|---|---|
| `backend` | `supabase/` (migraciones, RLS, triggers, pgTAP), `workers/` (Python, incluido el job `index`) y `.github/workflows/` |
| `frontend` | `apps/web`: páginas, route handlers, server actions, cargadores, caché y tests vitest |
| `qa` | Pruebas de la web por tandas: build, `next start`, criterios de aceptación en el navegador, HTTP, JS y regresiones. Prueba y no corrige |
| `ux-design` | Usabilidad, accesibilidad y diseño visual de `apps/web` con shadcn/ui y Tailwind (según SPEC012) |

**Skills** en `.claude/skills/`: se cargan bajo demanda, cada agente precarga las de su ámbito y `commit-conventions` es solo del orquestador. Si una skill contradice una spec, manda la spec, y la skill se corrige.

**Reglas del reparto**
- Cada encargo a un agente es **una tarea** de un `tasks.md` aprobado, con la ruta de la spec, el criterio de aceptación y lo ya decidido. El agente solo sabe lo que dice el encargo.
- Las tareas que cruzan capas se dividen: primero `backend` (migración), después `frontend` sobre esa migración. El diseño (`ux-design`) va sobre una pantalla que ya funciona, o en paralelo si no toca la misma.
- Se pueden lanzar a la vez agentes con tareas independientes que no toquen los mismos ficheros.
- **`qa` prueba por tandas** (decisión del humano, 28-12-2026). Los `frontend` que trabajan en paralelo entregan con vitest, lint y typecheck en verde, y **no compilan ni levantan el servidor**, porque `.next` es compartida. Al terminar la tanda, `qa` compila y prueba una vez. Los fallos vuelven al `frontend` de esa tarea a través del orquestador.
  - **Una sola pasada completa por spec** (decisión del humano, 29-12-2026), después del diseño y de `/code-review`. Antes, solo una comprobación rápida con los scripts. Los repasos se limitan a lo que ha cambiado.
  - **Scripts comunes** en `scripts/qa/` (ver su `README.md`): datos, comprobaciones y build, servidor, HTTP y recorrido de páginas. No se reescriben en cada tanda.
  - **Dos `qa` a la vez** si la spec toca la web pública y el panel. El orquestador siembra un prefijo para cada uno, compila y levanta el servidor una vez; al final lo para y limpia. El de la web pública usa Playwright MCP y el del panel, `scripts/qa/lib.mjs`.
- **Colaboración directa**:
  - El diseño se revisa **una vez por spec**, en una pasada final de `ux-design` con el navegador (Playwright MCP; ver "Navegador y plugins") (la última tarea visible de la spec). `frontend` solo lanza a `ux-design` en una tarea si el encargo lo pide (pantallas con mucha interacción nueva), y en una sola ronda.
  - `backend` y `frontend`, si trabajan a la vez y el encargo da el nombre del otro, pueden consultarse el contrato de datos con `SendMessage`.
  - Nada de eso cambia el alcance, el orden de despliegue ni la spec: lo que lo haga vuelve al orquestador.
- Los agentes **no** hacen commits ni push, no tocan producción y nunca aprueban `migrate`. Tampoco marcan `[x]` en `tasks.md`: eso lo hace el orquestador cuando ha revisado el diff y la verificación está en verde.
- El orquestador no da por buena una tarea por el informe del agente:
  - **por tarea**, verificación ligera: revisa el diff y repite lint, typecheck y tests. El build, la medición y el navegador los hace `qa` al cerrar la tanda, y el orquestador contrasta lo que falle o le ofrezca dudas;
  - **antes del commit**, la verificación completa de las capas tocadas (ver "Verificación y despliegue").

**Navegador y plugins**
- **Navegador**: Playwright MCP (`.mcp.json`, con versión fija en el `package.json` de la raíz; Edge headless con perfil aislado). Solo contra `next start` en local, nunca contra producción. Los agentes comparten ese navegador, así que **solo uno lo usa a la vez**.
- `scripts/browser.mjs` (y `scripts/qa/`, que lo usa) queda de respaldo para el login de admin por cookie, las pasadas largas (varios anchos y temas) y cuando dos agentes necesitan navegador a la vez.
- **Datos temporales** en la BD local: cada agente usa un prefijo propio (`spec017-ux/…`) y borra solo lo suyo.
- **Plugins**: son apoyo. Si uno choca con este fichero, con una spec o con una skill de `.claude/skills/`, mandan estos.
  - `/code-review` (integrada en Claude Code, no el plugin de PRs): sobre el diff local antes de un commit grande. Los niveles `max` y `ultra`, solo si los pide el humano.
  - `frontend-design`: dirección estética de pantallas nuevas (la futura cabecera y el logo), dentro de `ui-design-system`.
  - `code-simplifier`: solo bajo petición, sin cambiar comportamiento ni alcance.
  - `superpowers`: solo `systematic-debugging` y `verification-before-completion`. Sus planes, worktrees y ramas no sustituyen el flujo SDD.
  - `github` (MCP): todo lo de GitHub. `gh` solo para seguir la CI, `migrate` y el despliegue, que el plugin no cubre (decisión del humano, 29-12-2026).
  - `skill-creator`: para crear o mejorar las skills del proyecto.

## Arquitectura (4 capas)

`Fuentes → Ingesta (Python en GitHub Actions) → Datos (Supabase: Postgres) → Next.js (API + UI en Vercel)`

| Capa | Dónde corre | Responsabilidad |
|---|---|---|
| Ingesta | `workers/` en GitHub Actions (cron) | Conectores de GitHub, catálogos homebrew y YouTube. Idempotentes, con reintentos y respeto de los rate limits. |
| Procesamiento | `workers/` | Normalización, chunking, transcripciones y metadatos de vigencia. |
| Datos | Supabase | PostgreSQL. La columna de vectores se conserva, pero ya no se usa (SPEC009). |
| Consulta | `apps/web` en Vercel | Route handlers de Next.js (búsqueda, ranking, firmware, alertas) + UI. |

**No hay ningún servidor encendido permanentemente.** Los workers escriben en la BD y la web lee de ella. Se comunican solo a través de la base de datos.

## Stack (objetivo: 0 €)

- **Ingesta**: Python ≥3.12 (la CI usa 3.12), `uv`, `ruff`, `pytest`. Se ejecuta con workflows programados de GitHub Actions.
- **Datos**: Supabase (PostgreSQL). Migraciones SQL versionadas en `supabase/migrations` y tests pgTAP en `supabase/tests`. La Supabase CLI es una devDependency de la raíz (`pnpm db:start`, `db:reset`, `db:test`).
- **Web y API**: Next.js 16 con Cache Components (App Router; ver `apps/web/AGENTS.md`) + TypeScript + Tailwind, `pnpm`, `eslint`, `vitest`. Desplegada en Vercel.
- **IA**: solo en la ingesta (transcripciones y estimación de firmware), con el proveedor **detrás de una interfaz** en Python para poder cambiarlo. Hoy, Gemini gratuito. La web no llama a ninguna IA (SPEC009).

Estructura del monorepo: `apps/web`, `workers/`, `supabase/`, `.github/workflows/`, `docs/`.

## Reglas de dominio (no negociables)

1. **Metadatos de vigencia obligatorios** en cada documento y chunk: `source_url`, `published_at`, `last_verified_at`, `firmware_min`, `firmware_max` (numéricos para poder filtrar; `firmware_max = null` significa "en adelante") y `status` (`active | deprecated | warning`).
2. **Time-decay** en el ranking del RAG: se penaliza la antigüedad. Hay que avisar en la UI cuando la mejor fuente supera el umbral de antigüedad o pertenece a otro firmware.
3. **Toda respuesta cita sus fuentes** con enlace y fecha. Si no hay fuente, no hay respuesta inventada.
4. **Score de actividad normalizado**: las métricas se normalizan (log o min-max) antes de ponderarlas. Los pesos van en configuración, no en el código.
5. **Contenido legal**: solo homebrew, exploits públicos y documentación. Nada de enlaces a juegos, PKGs o firmwares pirateados ni a material con copyright.

## Verificación y despliegue

**Antes de cualquier commit**, todo en verde en local:
- BD: `pnpm db:test` (pgTAP). Las migraciones nuevas se aplican con `pnpm supabase migration up`.
- Workers: `uv run ruff check .`, `uv run ruff format --check .` y `uv run python -m pytest` (con la BD local, incluye los tests de BD).
- Web: `pnpm lint`, `pnpm typecheck`, `pnpm test` y `pnpm build`.
- Comprobación manual con datos reales de la BD local. El **comportamiento HTTP** (códigos de estado, redirecciones, 404) se comprueba con `next build` + `next start`, nunca solo con `next dev`: en desarrollo no hay prerender y los resultados engañan.

**Despliegue en dos pasos** cuando la web depende de una migración:
1. Commit de migración, workers y workflows → push → CI → un humano aprueba el job `migrate` → los jobs de datos (por ejemplo `ingest-github` o `ingest-alerts`) cargan lo necesario.
2. Commit de la web → push → Vercel despliega cuando la BD de producción ya está lista.

**Cierre de una spec**: comprobar el criterio de despliegue en producción, marcar la última tarea, poner la spec en `done` y actualizar [`docs/README.md`](docs/README.md) en el commit `docs(SPEC00X): cerrar spec`.

## Convenciones

- Código en inglés; docs, specs y UI en español.
- Migraciones: nunca se edita una ya aplicada; se crea otra nueva. Deben ser **compatibles hacia atrás** (añadir, no borrar ni renombrar lo que usa el código desplegado), porque se aplican solas a producción tras la CI y tu aprobación (job `migrate`) y no hay rollback automático. Si el código nuevo depende de una migración, se despliega en dos pasos: primero la migración y después el código.
- Secretos solo en `.env` (nunca en git). Hay que mantener `.env.example` al día.
- Tests: `pytest` (workers) y `vitest` (web). Cada conector se prueba con fixtures grabadas, sin llamadas reales en CI.
- Commits pequeños con referencia a la spec/tarea: `feat(SPEC003/T2): …`.
- Ante una ambigüedad hay que preguntar o anotarla en "Preguntas abiertas" de la spec, nunca suponer.
