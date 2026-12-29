# Tasks — SPEC025

Se empieza cuando SPEC009 esté publicada. Sin migración: un solo despliegue.

- [x] **T1 — Lista de nombres** (`frontend`; RF1, D1, D2; CA2): `/api/search/names` con los repos seguidos y la matriz, sin repetidos, con su categoría y con caché que se renueva al cambiar cualquiera de los dos. Funciones puras, con tests, para filtrar y para reemplazar la palabra que se está escribiendo.
- [x] **T2 — Filtros al momento e indicador** (`frontend`; RF2–RF4, D4; CA4–CA6): los filtros cambian la dirección al pulsarlos, sin perder foco, desplegable ni texto, y con "atrás" correcto. Incluye los enlaces que cambian la búsqueda sin salir de la página (chips y "Buscar sin este firmware"): hoy el foco se pierde al pulsarlos. Resultados atenuados y "Buscando…" a partir de 200 ms, y número de resultados anunciado.
- [x] **T2b — Campos nuevos** (`ux-design`, después de T2; D6, RF5; CA9): cápsula del buscador en `/buscar` y la portada, selector del radar y estilo base de los campos, con el panel revisado.
- [x] **T3 — Sugerencias** (`frontend`, después de T1 y T2b; RF1, D3, D5, RNF1–RNF3; CA1, CA3, CA6): *combobox* propio, cargado al entrar en el campo, en `/buscar` y en la portada.
- [x] **T4 — Revisión de diseño** (`ux-design`; RNF2–RNF4, CA7): lista, filtros e indicador a 320, 375 y 1280 px, en claro y oscuro, con teclado y lector de pantalla. Incluye dar más aire al texto respecto al borde del foco en el móvil.
- [x] **T5 — Pruebas** (`qa`, después de `/code-review`; CA1, CA3–CA7): criterios en el navegador, red lenta, sin JavaScript, fallo de la lista, JS por ruta y regresión de SPEC009.
- [x] **T6 — Skills y docs** (orquestador; D5): presupuesto de JavaScript en `ui-design-system`, para que no se lea como una prohibición.
- [ ] **T7 — Despliegue y cierre** (orquestador y usuario; CA8): verificación completa, commit y push con permiso, y prueba del usuario.
