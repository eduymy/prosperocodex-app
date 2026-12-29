---
name: testing-conventions
description: Cómo se prueba Prospero Codex en cada capa — úsala al escribir o arreglar tests de pytest (workers, conectores con respx, tests de BD), pgTAP (migraciones, RLS, triggers, auditoría), vitest (lógica pura y validación de la web) o al comprobar el comportamiento HTTP con next build + next start. Incluye las trampas conocidas del entorno.
---

# Convenciones de testing

Todo en verde antes de entregar (ver "Verificación y despliegue" en `AGENTS.md`). Un informe de "tests en verde" lleva siempre el número de tests y el comando real.

## pytest (workers/)
- Se ejecuta con `uv run python -m pytest`. `uv run pytest` da "Acceso denegado" en este equipo.
- **Marcador `db`** (`workers/pyproject.toml`): los tests que necesitan Postgres usan la BD local (`DATABASE_URL` del `.env`) y se saltan si no está. En la CI, el job `workers` ejecuta `-m "not db"` y el job `db` los de BD.
- **Sin llamadas reales**: usa respx con respuestas grabadas. Hay helpers en `workers/tests/github_fakes.py` y datos en `workers/tests/fixtures/`. Los clientes aceptan un transport inyectable.
- **Casos obligatorios de un conector**:
  - éxito normal;
  - una segunda ejecución sin cambios, que escribe 0;
  - 404 de un elemento, que sigue con los demás;
  - rate limit o cuota, que corta sin bloquearse;
  - formato cambiado o datos incompletos, que se cuentan como inválidos y no rompen;
  - **que un fallo no borre ni vacíe datos buenos ya guardados**.
- Los casos de firmware se comparten con la web en `shared/firmware_cases.json` (`conftest.load_cases`).
- Los tests de BD limpian sus propias filas o usan identificadores únicos (prefijos tipo `fw-test/`). No dependen del orden ni de datos previos.

## pgTAP (supabase/tests/database/)
- Se ejecuta con `pnpm db:test`. Las migraciones nuevas se aplican con `pnpm supabase migration up`. **No uses `db:reset` sin avisar**: borra los datos locales.
- Un fichero por spec o área, numerado (`0N_nombre.test.sql`), con `plan(N)` exacto, dentro de `begin; … rollback;`.
- **Usuarios y roles**:
  ```sql
  set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
  set local role authenticated;   -- o anon
  ...
  reset role;
  set local request.jwt.claims = '';  -- volver a "worker": sin esto, auth.uid() sigue con el usuario anterior
  ```
- RLS: comprueba que `anon` y un autenticado sin admin no escriben (`throws_ok` con `42501`, o 0 filas afectadas) y que el admin sí. En las tablas editables comprueba también la fila de `admin_audit`.
- **Independencia**: no cuentes filas absolutas de tablas que el uso real llena (por ejemplo, `admin_audit`): busca la fila concreta. Para fechas futuras usa margen (`current_date + 2`), porque la BD está en UTC y algunas reglas usan el día de Madrid.
- Modelos: `07_admin.test.sql` (RLS, auditoría y funciones del panel) y `08_firmware_admin.test.sql` (triggers con errcode propio y vistas con descartes).

## vitest (apps/web)
- Se ejecuta con `pnpm test`. La lógica va en funciones puras en `src/lib/**` con su `*.test.ts` al lado. Los componentes no se testean con vitest.
- En `src/lib/admin/*`, usa imports relativos: el alias `@/` no está configurado en `vitest.config.ts`.
- La validación de formularios (`src/lib/admin/validation.ts`) se prueba con `FormData` real. Los errores deben nombrar el campo ("Peso: …") y se comprueban con `toMatch(/^Campo/)`.

## HTTP (estados, redirecciones, 404)
- **Siempre con `pnpm build` + `pnpm exec next start -p <puerto libre>`**, nunca solo con `next dev`: en desarrollo no hay prerender y los resultados engañan.
- Para el servidor al terminar **por el puerto** (`Get-NetTCPConnection -LocalPort <puerto> -State Listen` → `Stop-Process -Id <OwningProcess>`): parar solo el `pnpm` o la tarea en segundo plano deja el `node` huérfano y el puerto ocupado. Si el puerto está ocupado por un proceso que no es tuyo, usa otro y no lo mates.
- **Nunca `python3`**: en este equipo es el alias de Microsoft Store y se queda colgado esperando. Usa `python` (o `uv run python`).
- `curl` a HTTPS externo necesita `--ssl-no-revoke` (ya está en `~/.curlrc`). Un `000` es un error, no se reintenta en bucle. En Git Bash, las rutas que empiezan por `/` en `curl -w` se convierten en rutas de Windows: usa `MSYS_NO_PATHCONV=1`.
- Las server actions necesitan la cabecera `Origin` si las llamas desde un script.
- Con Cache Components y Suspense, el HTML crudo llega troceado (`<template id="P:…">` que completa un script). Un formulario puede parecer cortado al leerlo con regex: no es un fallo de la página. Construye los campos a mano en los scripts de prueba.
- **Navegador** (teclado, foco, anchos y temas): Playwright MCP (`mcp__playwright__*`, configurado en `.mcp.json`), solo contra `next start` en local. Es un único navegador compartido: lo usa un agente a la vez y se cierra con `browser_close`.
- **Datos temporales**: prefijo propio por agente (`specNNN-ux/…`), y cada uno borra solo los suyos. El radar y otras consultas se cachean: inserta los datos antes de `pnpm build`.
- **Navegador de respaldo** (login de admin por cookie, pasadas largas o dos agentes a la vez): `scripts/browser.mjs` controla el Edge del sistema con `playwright-core` (devDependency de la raíz, sin descargar navegadores). `openBrowser({ baseURL, admin: true, width, colorScheme })` inicia sesión con el admin local (solo contra el Supabase local). En Windows, impórtalo con una URL `file:///C:/…`, porque una ruta `C:/…` da `ERR_UNSUPPORTED_ESM_URL_SCHEME`.
- **Scripts de `qa`** en `scripts/qa/` (ver su `README.md`): datos con prefijo, build con el JS por ruta, servidor, HTTP y recorrido de páginas por anchos y temas.
- Para ver una espera de la CI: `gh run watch <id> --exit-status` y, para saber si `migrate` espera aprobación, `gh api repos/eduymy/prosperocodex-app/actions/runs/<id>/pending_deployments`. Nunca uses bucles con grep sobre los nombres de los jobs.
