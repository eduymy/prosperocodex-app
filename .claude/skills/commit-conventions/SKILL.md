---
name: commit-conventions
description: Cómo hace el orquestador los commits, los push y el despliegue en Prospero Codex — úsala antes de cada git commit o git push, al agrupar tareas de una spec en commits, al desplegar una migración (dos pasos, job migrate) o al cerrar una spec. Cubre el formato de los mensajes, la firma GPG, la coautoría, los permisos del usuario y la espera de la CI. Los subagentes no hacen commits.
---

# Commits, push y despliegue

Solo el orquestador toca git para escribir. Los subagentes tienen git de solo lectura y nunca marcan `[x]` en `tasks.md`.

## 1. Antes de cada commit
1. **Pedir permiso al usuario** para el commit y, aparte, para el push. Si la pregunta ya anunciaba el paso ("si va bien, hago el commit de cierre"), el "adelante" lo cubre.
2. **Revisar el diff** (`git diff`, `git status`). Nunca fiarse solo del informe de un agente. Comprobar que no se cuelan:
   - secretos, `.env` o `.env.local`;
   - ficheros temporales o del scratchpad;
   - `.claude/settings.local.json`;
   - lockfiles que no tocan.
3. **Verificación completa en verde** de las capas tocadas (ver `AGENTS.md`, "Verificación y despliegue", y la skill `testing-conventions`).
4. Marcar `[x]` en `tasks.md` las tareas revisadas, en el mismo commit.
5. `git add` con rutas concretas, nunca `git add -A` a ciegas.

## 2. Formato del mensaje
- Prefijo y referencia: `feat(SPEC00X/T3-T5): …`, `fix(SPEC00X/T7): …`, `docs(SPEC00X): …`, `chore: …` (lo que no es de una spec) y `ci: …`.
- Asunto en español, en minúscula tras los dos puntos, sin punto final, en unos 72 caracteres.
- Cuerpo opcional con viñetas que digan qué y por qué.
- **Siempre** termina con una línea en blanco y:
  ```
  Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
  ```
- Se pasa con heredoc (`git commit -F - <<'EOF' … EOF`) para no romper comillas ni acentos.

## 3. Cómo se agrupan los commits de una spec
El usuario prefiere commits al final, por bloques, no uno por tarea:
1. `docs(SPEC00X): spec … aprobada y tasks`, al aprobar.
2. **Si hay migración**: `feat(SPEC00X/T1-Tn): …` con la migración, los tests pgTAP, los workers y los workflows. Es el paso 1 del despliegue.
3. `feat(SPEC00X/Tn-Tm): …` con la web. Es el paso 2, solo cuando la BD de producción ya está lista.
4. `docs(SPEC00X): cerrar spec`: última tarea en `[x]`, estado `done` en la spec y en `docs/README.md`.

Si no hay migración, los pasos 2 y 3 se unen en un commit de la web. Y `docs/README.md` cambia en el mismo commit en que una spec se crea o cambia de estado.

## 4. Firma GPG
- Los commits se firman (configuración global). **Nunca** `--no-gpg-sign` ni `-c commit.gpgsign=false`, ni `--no-verify`.
- Si la firma falla o se cuelga, el agente GPG está bloqueado. Lo resuelve el orquestador, sin pedírselo al usuario: `"/c/Program Files/GnuPG/bin/gpgconf.exe" --kill gpg-agent`, después `--launch gpg-agent`, una firma de prueba (`echo test | timeout 150 "/c/Program Files/GnuPG/bin/gpg.exe" --clearsign`) y se repite el commit.
- No se usa `--amend` en commits ya subidos. Para corregir algo se hace otro commit.

## 5. Push y despliegue
- `git push origin main` (se trabaja en `main`).
- **Paso 1, migración:**
  1. Haz push y localiza el run por el SHA completo: `gh run list --commit <sha-completo>`. Con el SHA corto no sale nada.
  2. Lanza `gh run watch <id> --exit-status` en segundo plano.
  3. Para saber si `migrate` espera aprobación, consulta `gh api repos/eduymy/prosperocodex-app/actions/runs/<id>/pending_deployments` (una lista no vacía significa que espera). **Nunca** hagas un bucle con grep sobre los nombres de los jobs: el job se llama `migrate (Supabase production)`.
  4. En cuanto espere, **avisa al usuario y para**. Él aprueba `migrate` (yo nunca) y lo dice.
  5. Después lanza o comprueba los jobs de datos necesarios (`gh workflow run ingest-github.yml`, `ingest-alerts.yml`, …).
- **Paso 2, web:** Vercel despliega solo. Para saber si ya está, consulta `gh api repos/eduymy/prosperocodex-app/commits/<sha>/status`, en vez de sondear la web. Después comprueba la producción con `curl` (`--ssl-no-revoke` ya está en `~/.curlrc`; un `000` es un error): códigos 200, 307 y 404 de las rutas clave.
- Un cambio solo de `docs/` o `.claude/` no necesita esperar a la CI ni comprobar el despliegue.

## 6. Cierre de una spec
1. Comprueba el criterio de despliegue en producción.
2. Marca la última tarea `[x]` y pon `Estado: done` en `spec.md` y en `docs/README.md`.
3. Haz el commit `docs(SPEC00X): cerrar spec` y el push, con permiso.
4. Actualiza la memoria del estado del proyecto.
