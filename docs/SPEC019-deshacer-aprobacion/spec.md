# SPEC019 — Ignorar un candidato aprobado por error
Estado: approved   ·   Depende de: SPEC002, SPEC006, SPEC012

## Contexto
En `/admin/candidatos`, aprobar un candidato (`admin_approve_candidate`, SPEC006) crea o reactiva su repo en `github_repos` con `tracked = true` y deja el candidato en `approved`. La pestaña "Aprobados" no tiene ninguna acción. Si se aprueba uno por error, hoy solo se puede retirar el repo desde `/admin/repos` (`tracked = false`). El candidato sigue entonces como aprobado y no pasa a ignorado, así que el descubrimiento no lo excluye y el historial no explica por qué se retiró.

## Objetivo
Que el admin pueda ignorar, con una sola acción auditada, un candidato que aprobó por error. El candidato pasa a "Ignorados" con su motivo y el repo deja de seguirse.

## Alcance
**Dentro**
- Una acción "Ignorar" en la pestaña "Aprobados" de `/admin/candidatos`, con motivo obligatorio.
- Una función de BD que lo hace todo en una transacción.

**Fuera**
- Volver a pendientes: el usuario eligió solo "ignorar".
- Borrar documentos o chunks a mano: ya los quita la siguiente sincronización de `ingest-github`, como al retirar un repo.
- Tocar `firmware_compat`: sus entradas no se borran, y el trigger `firmware_repo_not_tracked` solo actúa al insertar o editar.
- Ignorar varios aprobados a la vez.

## Decisiones
- **D1 — Retirar e ignorar** (usuario, 28-12-2026). El candidato pasa a `ignored` con `ignored_reason`, `reviewed_at` y `reviewed_by`, y su repo pasa a `tracked = false`. El descubrimiento no vuelve a proponerlo, porque los workers ya excluyen los candidatos `ignored`.
- **D2 — Motivo obligatorio** (usuario, 28-12-2026). Funciona igual que `admin_ignore_candidates`: sin motivo se rechaza (`22023`).
- **D3 — Orden** (usuario, 28-12-2026). Va justo después de SPEC014 y antes de SPEC016 y SPEC017.
- **D4 — Sin confirmación modal.** Es reversible: el repo se puede volver a seguir desde `/admin/repos`, y el candidato se puede aprobar desde "Ignorados". Basta con el motivo obligatorio, según SPEC012 D4.

## Requisitos funcionales
- **RF1 — Función `admin_unapprove_candidate(candidate_id uuid, reason text)`.**
  - Es `security invoker` y exige `is_admin()`.
  - Solo actúa sobre candidatos en `approved`. Con otro estado lanza un error claro.
  - En la misma transacción pone el candidato en `ignored` con el motivo y pone `tracked = false` en el repo con el mismo nombre (sin distinguir mayúsculas). Si el repo no existe, no falla.
  - Las dos escrituras quedan en `admin_audit` mediante los triggers existentes.
  - Permisos: `revoke` a `public` y `anon`, y `grant` a `authenticated`.
- **RF2 — Acción en "Aprobados".** Cada fila tiene un formulario con el campo de motivo y el botón "Ignorar" (`SubmitButton`). El servidor revalida candidatos y repos, invalida las cachés del ranking y muestra el aviso "Candidato ignorado y repo retirado: sus documentos se quitan en la próxima sincronización".
- **RF3 — Skills.** Se actualiza lo que describa el flujo de candidatos.

## Requisitos no funcionales
- La migración es compatible hacia atrás (solo añade una función) y se despliega en dos pasos: primero la migración y después la web.
- No añade JS de cliente: la página sigue siendo un formulario de servidor.

## Modelo de datos / contratos
- Sin columnas nuevas, solo la función de RF1.

## Criterios de aceptación
- **CA1** — pgTAP:
  - un aprobado pasa a `ignored` con su motivo y su repo a `tracked = false`, con entradas en `admin_audit`;
  - sin motivo, se rechaza;
  - con un candidato pendiente o ignorado, se rechaza;
  - sin ser admin o como `anon`, se rechaza;
  - sin repo, el candidato cambia igual.
- **CA2** — En `/admin/candidatos?estado=approved`, "Ignorar" con motivo mueve el candidato a "Ignorados" y el repo desaparece de los seguidos en `/admin/repos` (navegador con `next build` + `next start`).
- **CA3** — `pnpm db:test`, workers (ruff y pytest) y web (lint, typecheck, test y build) en verde.
- **CA4** — Producción: migración aplicada (`migrate`) y web desplegada, con la acción visible en "Aprobados".

## Preguntas abiertas
Ninguna.
