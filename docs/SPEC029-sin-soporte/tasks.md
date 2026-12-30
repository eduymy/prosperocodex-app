# Tasks — SPEC029

Hay migración: despliegue en dos pasos.

- [x] **T1 — Migración** (`backend`; RF1, RF2, RF4, RNF1; CA1): lista de lo que no llega al último firmware, "Sigue sin soporte" en lote y su "Deshacer", RLS, auditoría y pgTAP.
- [x] **T2 — Cola y bandeja** (`frontend`, después de T1; RF1–RF3; CA2): cola en `/admin/revisar` con la lista en bloque de SPEC030, "Corregir" y el número en el inicio.
- [x] **T3 — Revisión de diseño** (`ux-design`, después de T2; RNF2; CA3).
- [x] **T4 — Pruebas** (`qa`, después de `/code-review`; CA2, CA3).
- [x] **T4b — "Corregir" en una ventana** (`frontend`; D6, RNF2; CA2): guardar, errores y cancelar sin salir de la lista ni perder lo marcado.
- [ ] **T5 — Despliegue y cierre** (orquestador y usuario; CA4): migración con `migrate`, web, prueba del usuario, y skills y docs al día.
