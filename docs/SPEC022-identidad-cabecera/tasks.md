# Tasks — SPEC022

Se empieza cuando SPEC021 esté cerrada. No hay migración: la web se despliega en un solo paso.

- [x] **T1 — Marca** (`ux-design`; RF1, RF2, RF5, RNF2, RNF5; CA1): componente del logo, iconos de la pestaña y de iOS, variables de color de marca en claro y oscuro, y Syne para el nombre y los títulos principales. Se borran los SVG de la plantilla que no se usan. Actualiza la skill `ui-design-system`.
- [x] **T2 — Cabecera y selector de tema** (`frontend`, después de T1; RF3, RF6, D2, D4, D6, RNF4; CA2, CA5): cabecera nueva en las seis páginas públicas, franja baja en las interiores, selector de un botón con tests de su lógica, y logo en el panel y su acceso. El panel usa el mismo selector solo si no cambia su diseño; si no, conserva el actual.
- [x] **T3 — Portada** (`frontend`, después de T2; RF4, D2, D3, D5; CA3, CA4): cabecera y bloque del buscador en una sola pieza, título y frase nuevos, y el ojo de la tormenta con su giro y su pausa en lugar de las manchas de color. En el móvil, el dibujo no pasa por detrás del texto.
- [x] **T4 — Pruebas** (`qa`; CA1–CA5, RNF1, RNF2): las seis páginas a 320, 375, 768 y 1280 px en claro y oscuro, tema con y sin elección guardada, buscador, transiciones entre páginas, movimiento reducido, JS de primera carga y peso de la letra.
- [x] **T4b — Volver atrás tras un enlace interno** (`frontend`; RF7, D7; CA8): "Saltar al contenido" sin entrada de historial e índices del panel con el estado de Next. Lo prueba el orquestador en el navegador.
- [x] **T5 — Revisión de diseño** (`ux-design`; RNF3, CA3, CA6): una pasada final con el navegador, con contraste medido durante el giro, foco sobre la franja y comparación con la maqueta.
- [x] **T5b — Propuestas de la revisión de diseño** (`ux-design`; D8; CA9): ojo hasta el borde en pantallas muy anchas, borde de la tarjeta del buscador en oscuro, y portada sin desbordes con la letra ampliada.
- [x] **T5c — Píldora del menú con transición** (`frontend`; D9; CA10): la píldora se desliza entre secciones con la transición de página. Lo prueba el orquestador en el navegador.
- [x] **T6 — Verificación, producción y cierre** (orquestador y usuario; CA6, CA7): verificación completa, `/code-review` del diff, commit y push con permiso, CI, Vercel y producción, y prueba del usuario en el ordenador y en el móvil.
- [x] **T7 — Cabecera fija** (orquestador; D10): cabecera fija en las seis páginas públicas, solo el menú en el móvil, foco nunca tapado y transiciones entre páginas revisadas a 320, 375 y 1280 px.
- [x] **T8 — Alertas al bajar** (orquestador; D11): aparición de cada tarjeta al entrar en pantalla, repetida al filtrar, sin tarjetas ocultas y con movimiento reducido.
