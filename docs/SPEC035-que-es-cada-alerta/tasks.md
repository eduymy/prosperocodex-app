# Tasks — SPEC035

Dos despliegues: primero la migración y el job (con `migrate`) y, cuando haya frases en producción, la web.

- [ ] **T1 — Frases en la BD** (`backend`; RF1, RF6, RNF2, RNF3; CA1): tabla de frases, su texto en `active_alerts`, permisos, auditoría y pgTAP.
- [ ] **T2 — Escribir las frases** (`backend`, con T1; RF1 a RF4, RF7, RNF1; CA2, CA3): fase nueva del job `index`, con tope diario, comprobaciones y tests sin llamadas reales.
- [ ] **T3 — Prueba con textos reales** (orquestador y usuario): unas 20 frases en local, revisadas por el usuario antes de publicar.
- [ ] **T4 — Primer despliegue** (orquestador y usuario): commit, CI, `migrate` y primera ejecución de `index`.
- [ ] **T5 — Frases en la web** (`frontend`, después de T1; RF5, D5, D6; CA4, CA5): `/alertas` y portada.
- [ ] **T6 — Corregir en el panel** (`frontend`, después de T1; RF6, D7; CA6): ventana en "Alertas activas".
- [ ] **T7 — Diseño** (`ux-design`, después de T5 y T6; RNF4).
- [ ] **T8 — Pruebas** (`qa`, después de `/code-review`; CA4 a CA6 y regresión de `/alertas`, la portada y "Alertas activas").
- [ ] **T9 — Despliegue y cierre** (orquestador y usuario; CA7).
