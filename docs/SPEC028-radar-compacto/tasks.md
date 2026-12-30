# Tasks — SPEC028

Se empieza cuando SPEC026 esté publicada. No hay migración. La maqueta aprobada (barras por tramo) está fuera del repo, en la carpeta de maquetas del proyecto; los botones de versión y los estados "Parcial" y "Parcheado" que enseña se quitan (D7, D10), y falta la línea "Sin soporte" (D11).

- [x] **T1 — Tramos, estados y sin soporte** (`frontend`; RF1, RF5, RF6, D4–D6, D10, D11; CA1, CA2, CA8, CA9): función pura, con tests, que agrupa las versiones del resumen de la matriz y dice qué tramo va abierto y qué versión se marca. Tests también para la línea cerrada de cada categoría: número, primeros nombres y avisos. Los dos estados en `status.ts`, el buscador y el formulario del panel, y la lista de herramientas sin soporte para una versión.
- [x] **T2 — `/firmware`** (`frontend`, después de T1; RF1–RF4, RF6, D1–D7, D9, D11, RNF1, RNF2; CA2–CA5): orden nuevo, campo compacto con el último firmware, resumen plegado y gráfica por tramos. Sin saltos al llegar el resumen.
- [x] **T3 — `/firmware/[version]`** (`frontend`, después de T2; RF2, RF5, RF6, D8, D10, D11; CA2–CA4, CA8): las mismas categorías plegadas y la línea "Sin soporte", sin perder ningún dato. Matriz visual con los dos estados.
- [x] **T4 — Revisión de diseño** (`ux-design`; RNF1–RNF3; CA6): fidelidad a la maqueta, avisos a la vista, teclado, y alturas a 320, 375, 768 y 1280 px, en claro y oscuro.
- [x] **T5 — Pruebas** (`qa`, después de `/code-review`; CA2–CA6, CA8, CA9): datos comparados con los de antes, casos sin datos y con error, CLS, JS por ruta y regresión de SPEC023 y SPEC025.
- [x] **T6 — Despliegue y cierre** (orquestador y usuario; CA7): verificación completa, commit y push con permiso, prueba del usuario, y skills y docs al día.
- [x] **T7 — Portada sin botones de versión** (orquestador, tras el cierre; D7): enlace a los tramos de `/firmware` en su lugar. Sale con el siguiente despliegue de la web.
