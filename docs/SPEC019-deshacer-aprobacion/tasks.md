# Tasks — SPEC019 Ignorar un candidato aprobado por error

Orden: de arriba abajo. Despliegue en dos pasos: T1 (migración) va en su propio commit y se aplica en producción (`migrate`) antes de desplegar la web (T2–T4).

## BD (`backend`)
- [x] **T1 — `admin_unapprove_candidate(candidate_id, reason)`.**
  - Migración nueva con la función de RF1: `security invoker`, `is_admin()`, solo candidatos en `approved` y motivo obligatorio (`22023`).
  - En una transacción, el candidato pasa a `ignored` con su motivo y el repo a `tracked = false`, buscándolo sin distinguir mayúsculas. Si el repo no existe, no falla.
  - Grants como los de `admin_ignore_candidates`.
  - pgTAP: todos los casos de CA1, incluidas las entradas en `admin_audit`.

  *(RF1, D1, D2, CA1)*

## Web (`frontend`)
- [x] **T2 — Acción "Ignorar" en "Aprobados".**
  - Server action `unapproveCandidate` en `src/app/admin/actions.ts`, con el motivo validado como en `ignoreCandidates`.
  - Formulario por fila en `/admin/candidatos?estado=approved`, con el motivo y un `SubmitButton`.
  - Revalida candidatos, repos y ranking, y muestra el aviso de RF2.
  - Tests vitest de la validación.

  *(RF2, D4, CA2)*

## Cierre
- [x] **T3 — Skills** *(orquestador)*: el flujo de candidatos en las skills que lo describan. *(RF3)*
- [x] **T4 — Revisión de diseño** *(ux-design)*: pasada con `scripts/browser.mjs` sobre la pestaña "Aprobados", en móvil y escritorio, sin JS nuevo. *(CA2, CA3)*
- [ ] **T5 — Producción**: `migrate` aplicado y web desplegada, con la acción visible. *(CA4)*
