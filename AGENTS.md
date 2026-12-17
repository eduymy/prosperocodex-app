# AGENTS.md — Prospero Codex

Base de conocimiento **viva** de la scene de PS5 (jailbreak, homebrew, firmware). Ingesta continua desde GitHub, catálogos homebrew y YouTube + buscador RAG híbrido con **control estricto de vigencia temporal**. La regla central es que un dato sin fecha ni rango de firmware no vale nada.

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

**Índice**: [`docs/README.md`](docs/README.md) lista todas las specs, también las previstas (`planned`), con su estado y dependencias. Se actualiza en el mismo commit en que una spec se crea o cambia de estado.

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
| `ux-design` | Usabilidad, accesibilidad y diseño visual de `apps/web` con shadcn/ui y Tailwind (según SPEC012) |

**Skills** (`.claude/skills/`, se cargan bajo demanda y los agentes las precargan):
- `ps5-scene-domain`: reglas de dominio (vigencia, firmware, matriz y señales, solo PS5, contenido legal, score y configuración en la BD);
- `ingestion-connectors`: patrones de los conectores y jobs de ingesta;
- `testing-conventions`: cómo se prueba cada capa y las trampas del entorno;
- `ui-design-system`: tokens, componentes de shadcn/ui, formularios del panel, badges, revisión del CLI y presupuesto de JS (SPEC012);
- `data-visualization`: gráficos con Recharts en diferido, datos del servidor y equivalentes accesibles (SPEC012);
- `hybrid-rag`: troceado, embeddings, job `index`, firmware con LLM, búsqueda híbrida `search_chunks` con time-decay y filtro de firmware, y `/buscar` (SPEC007);
- `commit-conventions` (solo el orquestador): commits, push, despliegue en dos pasos y cierre de una spec.

Si una skill contradice una spec, manda la spec, y la skill se corrige.

**Reglas del reparto**
- Cada encargo a un agente es **una tarea** de un `tasks.md` aprobado, con la ruta de la spec, el criterio de aceptación y lo ya decidido. El agente solo sabe lo que dice el encargo.
- Las tareas que cruzan capas se dividen: primero `backend` (migración), después `frontend` sobre esa migración. El diseño (`ux-design`) va sobre una pantalla que ya funciona, o en paralelo si no toca la misma.
- Se pueden lanzar a la vez agentes con tareas independientes que no toquen los mismos ficheros.
- **Colaboración directa**:
  - El diseño se revisa **una vez por spec**, en una pasada final de `ux-design` con el navegador headless de `scripts/browser.mjs` (la última tarea visible de la spec). `frontend` solo lanza a `ux-design` en una tarea si el encargo lo pide (pantallas con mucha interacción nueva), y en una sola ronda.
  - `backend` y `frontend`, si trabajan a la vez y el encargo da el nombre del otro, pueden consultarse el contrato de datos con `SendMessage`.
  - Nada de eso cambia el alcance, el orden de despliegue ni la spec: lo que lo haga vuelve al orquestador.
- Los agentes **no** hacen commits ni push, no tocan producción y nunca aprueban `migrate`. Tampoco marcan `[x]` en `tasks.md`: eso lo hace el orquestador cuando ha revisado el diff y la verificación está en verde.
- El orquestador no da por buena una tarea por el informe del agente:
  - **por tarea**, verificación ligera: revisa el diff, ejecuta el build con la medición que pida la spec y un script de navegador sobre lo que cambia;
  - **antes del commit**, la verificación completa de las capas tocadas (ver "Verificación y despliegue").

## Arquitectura (4 capas)

`Fuentes → Ingesta (Python en GitHub Actions) → Datos (Supabase: Postgres + pgvector) → Next.js (API + UI en Vercel)`

| Capa | Dónde corre | Responsabilidad |
|---|---|---|
| Ingesta | `workers/` en GitHub Actions (cron) | Conectores de GitHub, catálogos homebrew y YouTube. Idempotentes, con reintentos y respeto de los rate limits. |
| Procesamiento | `workers/` | Normalización, chunking, metadatos de vigencia y embeddings. |
| Datos | Supabase | PostgreSQL + pgvector: relacional y vectorial en un único sitio. |
| Consulta | `apps/web` en Vercel | Route handlers de Next.js (búsqueda híbrida, ranking, firmware, chat) + UI. |

**No hay ningún servidor encendido permanentemente.** Los workers escriben en la BD y la web lee de ella. Se comunican solo a través de la base de datos.

## Stack (objetivo: 0 €)

- **Ingesta**: Python ≥3.12 (la CI usa 3.12), `uv`, `ruff`, `pytest`. Se ejecuta con workflows programados de GitHub Actions.
- **Datos**: Supabase (PostgreSQL + pgvector). Migraciones SQL versionadas en `supabase/migrations` y tests pgTAP en `supabase/tests`. La Supabase CLI es una devDependency de la raíz (`pnpm db:start`, `db:reset`, `db:test`).
- **Web y API**: Next.js 16 con Cache Components (App Router; ver `apps/web/AGENTS.md`) + TypeScript + Tailwind, `pnpm`, `eslint`, `vitest`. Desplegada en Vercel.
- **IA**: proveedor de LLM y embeddings **detrás de una interfaz** (en Python y en TS) para poder cambiarlo. Gemini al inicio. Un solo modelo de embeddings por índice: si se cambia, se reindexa.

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
