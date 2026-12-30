# Tasks — SPEC026

Se empieza cuando SPEC025 esté publicada: las dos cambian la portada y comparten `qa`. No hay migración.

- [x] **T1 — Agrupación** (`frontend`; RF1–RF4, D1–D9; CA1, CA2): funciones puras, con tests, que a partir de las alertas activas dan los grupos, las destacadas, los días en hora peninsular, los días plegados y el resumen de hoy. Ninguna alerta se pierde ni se repite.
- [x] **T2 — Página y portada** (`frontend`, después de T1; RF1–RF5, D8, RNF1, RNF2; CA2–CA4, CA7): `/alertas` según la maqueta, con los grupos y los días antiguos en HTML nativo, los filtros con su número y la portada según D8, con las 5 primeras ya agrupadas.
- [x] **T3 — Revisión de diseño** (`ux-design`, después de T2; RNF1–RNF3; CA5): fidelidad a la maqueta, avisos de riesgo a la vista con el grupo cerrado, imágenes sociales en el móvil y en oscuro, y altura de la página, a 320, 375, 768 y 1280 px.
- [x] **T4 — Pruebas** (`qa`, después de `/code-review`; CA2–CA5, CA7): copia de los datos reales, grupos con ratón y teclado, aviso sin JavaScript, filtros, CLS, JS por ruta y regresión de SPEC005 y SPEC022.
- [x] **T6 — Máximo por canal** (orquestador; D11; CA8): regla en las destacadas y en la portada, con tests y comprobación en el navegador.
- [x] **T7 — Destacadas también en su día** (orquestador; D3; CA2): etiqueta "Destacada" en la lista, sin el enlace "más en Destacadas", y más separación entre los dos bloques.
- [x] **T8 — Resumen de hoy pulsable** (orquestador; D7; CA9): enlace al día de hoy, con sus grupos abiertos.
- [x] **T5 — Despliegue y cierre** (orquestador y usuario; CA6): verificación completa, commit y push con permiso, prueba del usuario, y skill `ui-design-system` y docs al día.
