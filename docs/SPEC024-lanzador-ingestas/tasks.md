# Tasks — SPEC024

Va después de cerrar SPEC023.

- [x] **T1 — Cuotas** (orquestador; RNF2): gasto de YouTube y de Gemini con 24 revisiones al día, a partir del código y de las ejecuciones reales. Si no cabe, se para y se decide con el usuario.
  - Hecha el 29-12-2026 con los registros de las 8 últimas ejecuciones de `ingest-alerts` y de `index`: **cabe**.
  - YouTube: 6 unidades por revisión, siempre igual. Con 24 al día son 144 de las 10.000 diarias de la cuota estándar.
  - Gemini: depende del contenido nuevo, no del número de revisiones. Sin nada pendiente, `index` hace 0 llamadas (visto en 2 de las 8). Las transcripciones tienen tope diario (120 min) y número máximo de intentos.
  - El límite ajustado de Gemini son los embeddings (unos 1.000 textos al día, medido en SPEC007): 505 en las 17 h revisadas. Ese gasto viene de releases, README y vídeos nuevos, y no cambia con esta spec.
  - GitHub: 3 llamadas a la API por revisión.
- [x] **T2 — Lanzador, horarios y pgTAP** (`backend`; RF1, RF2, RNF1; CA1, CA2): `pg_cron`, `pg_net`, token en Vault, tabla de lanzamientos con su resultado y su limpieza, y función de estado para el administrador. En la BD local y en la CI no se envía nada. Incluye la espera entre intentos de las transcripciones (D6, `workers/`).
- [x] **T3 — Workflows de respaldo** (`backend`; RF3): horarios de D3, sin duplicar el descubrimiento diario.
- [x] **T4 — Guía del token** (orquestador; RF6): crear, guardar y renovar.
- [x] **T5 — Estado en el panel** (`frontend`; RF4; CA3): último lanzamiento en el inicio de `/admin`, con aviso si falla o falta el token. Lo prueba `qa` y lo revisa `ux-design`.
- [x] **T6 — Despliegue 1** (orquestador y usuario; CA4): verificación completa, `/code-review`, commit y push con permiso, `migrate` (lo aprueba el usuario), token guardado por el usuario y primer lanzamiento comprobado. La web del panel sale después de la migración.
- [x] **T7 — Comprobación de 24 h** (orquestador; CA5): del 29-12 a las 12:17 UTC al 30-12 a las 12:17 UTC, 25 de alertas (una cada hora, sin huecos) y 4 de GitHub, todas en verde y sin contar los lanzamientos manuales.
- [ ] **T8 — Texto "cada hora", despliegue 2 y cierre** (orquestador y usuario; RF5; CA6).
