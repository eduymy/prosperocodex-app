# Tasks — SPEC032

Dos despliegues: primero la migración (con `migrate`) y después la web. La web se empieza cuando SPEC031 haya pasado `qa`, porque comparten ficheros.

- [x] **T1 — Vista `firmware_signals`** (`backend`; RF1, RF2; CA1, CA2): migración nueva y pgTAP.
- [x] **T2 — Aplicar amplía** (`frontend`, después de T1 y de SPEC031/T5; RF3, RF4; CA3, CA4): rango unido, hueco y comprobación en el servidor.
- [x] **T3 — Pruebas** (`qa`, después de `/code-review`; CA3, CA4 y regresión de la cola).
- [x] **T4 — Despliegue y cierre** (orquestador y usuario; CA5): migración, `migrate`, web, prueba del usuario y skills al día.
