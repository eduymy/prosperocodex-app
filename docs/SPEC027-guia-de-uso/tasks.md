# Tasks — SPEC027

T1, T1b y T1c se adelantan. T2 empieza cuando SPEC026 esté publicada, porque la guía explica cómo quedan las alertas. No hay migración.

- [x] **T1 — Textos** (orquestador y usuario; D2, D4, RNF2; CA5): borrador completo de las dos partes en `textos.md`, contrastado con lo que la web hace de verdad, y visto bueno del usuario.
- [x] **T1b — "Versión de prueba"** (`frontend`; D5, RF5): insignia y filtro. Se adelanta y se publica con SPEC025.
- [x] **T1c — Código de la consola** (`frontend`; D6, RF6; CA6): "26.07-14.20.00" se entiende como 14.20 en el radar y en el buscador. Se publica con SPEC025.
- [ ] **T2 — Página y pie** (`frontend`, después de T1; RF1, RF3, RF4, D1, D3; CA1–CA3): `/guia` con índice, los componentes reales de insignias y estados, enlaces de prueba, pie común en las páginas públicas y enlace desde "Qué ofrece". Test que falla si una sección o un estado se queda sin explicación.
- [ ] **T3 — Enlaces de ayuda** (`frontend`, con T2; RF2): el radar y el buscador llevan al apartado que explica sus estados, incluido "Estimado por IA".
- [ ] **T4 — Revisión de diseño** (`ux-design`, después de T2 y T3; RNF1; CA4): lectura cómoda, índice y enlaces de ayuda, a 320, 375 y 1280 px, en claro y oscuro.
- [ ] **T5 — Pruebas** (`qa`, después de `/code-review`; CA1–CA4): enlaces desde todas las páginas, enlaces de prueba, teclado, sin JavaScript y JS por ruta.
- [ ] **T6 — Despliegue y cierre** (orquestador y usuario; CA3, CA5): verificación completa, commit y push con permiso, enlaces de prueba en producción, prueba del usuario y docs al día.
