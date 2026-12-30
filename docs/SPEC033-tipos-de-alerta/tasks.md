# Tasks — SPEC033

Dos despliegues: primero la migración y la ingesta (con `migrate`) y después la web. Los tres tipos nuevos se activan en el panel al final.

- [x] **T1 — Tipos en la BD** (`backend`; RF1, RF3, RNF1, RNF3; CA1): migración con las columnas, los valores de partida, los permisos, la auditoría y pgTAP.
- [x] **T2 — Clasificador** (`backend`, con T1; RF2, RF7, D7, D9; CA2, CA3): prioridad, frases que mandan y peso solo para la puntuación.
- [ ] **T3 — Alertas activas por días** (`frontend`; RF8, RF9; CA7, CA8): no depende de la migración.
- [ ] **T4 — Tipos en el panel** (`frontend`, después de T1; RF3, RF4; CA4): crear, editar, desactivar y borrar en una ventana.
- [ ] **T5 — Tipos en la web pública y la API** (`frontend`, después de T1; RF5, RF6; CA4, CA5): filtros, insignias y `GET /api/alerts`.
- [ ] **T6 — Diseño** (`ux-design`, después de T3 a T5): una pasada sobre las dos secciones del panel y `/alertas`.
- [ ] **T7 — Pruebas** (`qa`, después de `/code-review`; CA4, CA5, CA7, CA8 y regresión de `/alertas` y la portada).
- [ ] **T8 — Despliegue y cierre** (orquestador y usuario; CA6): migración, `migrate`, web, activar los tres tipos, prueba del usuario y skills al día.
