# Tasks — SPEC030

Se empieza cuando `qa` termine con SPEC028, porque comparten la BD local. Hay migración: despliegue en dos pasos.

- [x] **T1 — Migración** (`backend`; RF1–RF4, RF6, D2, D3, D5–D7, D9, D10; CA1–CA3, CA5): origen de cada repo seguido, estado "en espera", categoría "Juegos y ports", términos sensibles y cebos editables, mínimo de 50 estrellas, aprobar en bloque y deshacer el lote, y "Firmware sin confirmar" sin las apps del catálogo. RLS, auditoría y pgTAP. Compatible con la web publicada.
- [x] **T2 — Lectura de GitHub** (`backend`, después de T1; RF5, D8, RNF1; CA4): README y releases solo de lo que ha cambiado, con repaso cada 7 días y reanudación si no da tiempo.
- [x] **T3 — Seguimiento automático y cola** (`backend`, después de T1; RF1, RF2, RF4, RNF2; CA1, CA2): repos del catálogo con su categoría, excepciones a la cola, candidatos completados en lote y las reglas aplicadas a los 648 actuales.
- [x] **T4 — Despliegue 1** (orquestador y usuario; RNF3): commit y push con permiso, el usuario aprueba `migrate`, y se comprueban la primera ingesta y el tamaño de la cola.
- [x] **T5 — Panel** (`frontend`, después de T1; RF2, RF3, RF6; CA3): lista en bloque con categoría editable, pestaña "En espera", ajustes nuevos, origen de cada repo seguido y contadores.
- [x] **T6 — Revisión de diseño** (`ux-design`, después de T5; RNF4): la lista en bloque en móvil y ordenador, y el ranking con 400 repos.
- [x] **T6b — Ranking por páginas** (orquestador; D11, RNF4; CA6).
- [x] **T7 — Pruebas** (`qa`, después de `/code-review`; CA3, CA6): lotes, sensibles, errores parciales y deshacer; ranking, buscador y radar con 400 repos.
- [x] **T8 — Despliegue 2 y cierre** (orquestador y usuario; CA7): web, prueba real del usuario, y skills y docs al día.
