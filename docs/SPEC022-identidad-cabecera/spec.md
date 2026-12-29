# SPEC022 — Identidad y cabecera
Estado: done   ·   Depende de: SPEC012, SPEC013, SPEC021

## Contexto
La web pública es casi toda en grises: la cabecera es texto sobre blanco, no hay logo y la pestaña del navegador lleva un icono sin relación con la marca. El usuario la ve sosa y demasiado informativa, y pidió un aire más moderno y un logo que acompañe al nombre (28-12-2026). Va antes del lanzamiento público (SPEC018).

Se le presentaron tres direcciones en una maqueta y eligió la **B, "La tempestad"**: Próspero es el mago de «La tempestad», y el logo es el ojo de una tormenta, que también se lee como un radar.

![Maqueta de la dirección B](direccion-b.png)

La maqueta fija el logo, los colores, la letra y la composición, no los detalles. Falta resolver el dibujo de fondo en el móvil, donde pasa por detrás del texto.

## Objetivo
Que Prospero Codex se reconozca de un vistazo y que la primera pantalla invite a buscar, sin perder claridad, accesibilidad ni velocidad.

## Decisiones (aprobadas por el usuario el 28-12-2026)
- **D1 — Dirección B**: logo del ojo de la tormenta, índigo y lavanda, y títulos en Syne.
- **D2 — Color a sangre solo en la portada.** En la portada, la cabecera y el bloque del buscador son una sola pieza índigo, de lado a lado. En las demás páginas, la cabecera es una franja índigo baja y el contenido sigue sobre fondo claro u oscuro, para que las listas se lean bien.
- **D3 — Título de la portada.** El nombre ya está en la cabecera, así que el `h1` pasa de "Prospero Codex" a "La scene de PS5, con fuente y fecha", con una sola frase debajo.
- **D4 — Selector de tema.** Los tres botones pasan a ser uno que alterna entre claro y oscuro. Sin elección guardada se sigue el tema del sistema. Se pierde la opción de volver a "sistema" a mano.
- **D5 — Movimiento.** El ojo de la tormenta gira muy despacio en la portada y sustituye a las manchas de color. Conserva el botón de pausa y queda quieto con movimiento reducido.
- **D6 — Panel.** Solo recibe el logo junto al nombre y el icono de la pestaña. Su diseño no cambia.
- **D7 — Volver atrás tras un enlace interno** (añadida por el usuario el 29-12-2026). Se corrige aquí un fallo anterior a esta spec: tras usar "Saltar al contenido" e ir a otra página, "atrás" cambiaba la dirección pero no el contenido.
- **D8 — Propuestas de la revisión de diseño** (aprobadas por el usuario el 29-12-2026). En pantallas muy anchas, el ojo de la tormenta sale por el borde de la ventana, como en la maqueta. En oscuro, la tarjeta del buscador de la portada lleva un borde lavanda suave. El contenido de la portada aguanta la letra al 200 % en el móvil.
- **D9 — La marca de la sección actual se desliza** (pedida por el usuario el 29-12-2026). Al cambiar de página, la píldora lavanda del menú se mueve de una sección a otra. Va con la transición de página, en CSS; el único JS nuevo son unas líneas en `FocusMain` que miran si la página estaba desplazada. Con movimiento reducido, o si el navegador no admite estas transiciones, cambia de sitio sin animación. Tampoco se anima si la página estaba desplazada hacia abajo: la píldora no debe entrar desde arriba.
- **D10 — Cabecera siempre a la vista** (pedida por el usuario el 29-12-2026, con la spec ya cerrada). Se queda fija arriba al bajar por la página. En el móvil se queda solo el menú, porque las dos filas quitarían 116 px de pantalla, y en ventanas muy bajas (un móvil tumbado) no se fija. No tapa el elemento enfocado, y donde la cabecera entera está fija la píldora se desliza también con la página desplazada.
- **D11 — Alertas con movimiento** (pedida por el usuario el 29-12-2026). Cada tarjeta de `/alertas` aparece con un fundido y una subida ligera cuando entra en pantalla, y al cambiar de filtro se repite. Antes se animaban todas a la vez al abrir, y las de abajo no se veían. Con movimiento reducido salen sin animación.

## Alcance
**Dentro**: logo e icono de la pestaña, cabecera de todas las páginas públicas, bloque principal de la portada, color de marca y letra de los títulos.

**Fuera**: secciones o enlaces nuevos, rediseño de las tarjetas y listas, colores de los estados de vigencia, imagen para compartir y SEO (SPEC018), y guía de uso.

## Requisitos funcionales
- **RF1 — Logo.** Un componente SVG que toma el color del texto y se distingue a 16 px. Es decorativo cuando va junto al nombre.
- **RF2 — Iconos.** Icono de pestaña en SVG, legible en pestañas claras y oscuras, con `favicon.ico` de respaldo e icono para iOS. Se borran los SVG de la plantilla de Next que no se usan en `public/`.
- **RF3 — Cabecera.** Logo con el nombre, los cinco enlaces en una píldora con la sección actual en lavanda y el selector de tema. En el móvil, los cinco enlaces siguen a la vista en su propia fila, sin menú desplegable. Los enlaces y sus destinos no cambian.
- **RF4 — Portada.** Según D2, D3 y D5. El buscador sigue en el bloque principal y funciona igual.
- **RF5 — Color y letra.** Los colores de marca son variables del tema, en claro y en oscuro. Syne solo se usa en el nombre y los títulos principales; el resto sigue en Geist.
- **RF6 — Selector de tema.** Según D4, sin destello al cargar. Quien ya eligió claro u oscuro conserva su elección.
- **RF7 — Enlaces internos.** Según D7. "Saltar al contenido" lleva el foco al contenido sin crear una entrada en el historial. Los índices del panel que enlazan a un apartado de la misma página también permiten volver atrás bien.

## Requisitos no funcionales
- **RNF1** — JS de primera carga: `/` 177,6 KB como máximo (hoy, 174,7). La cabecera sigue siendo un componente de servidor.
- **RNF2** — Syne se sirve desde la propia web, en un solo fichero y sin saltos visibles del texto al cargar.
- **RNF3** — WCAG 2.2 AA: contraste del texto sobre el índigo y sobre el dibujo en cualquier punto del giro, foco visible sobre la franja, sección actual marcada con algo más que el color y 320 px sin desbordes.
- **RNF4** — Se mantienen las transiciones entre páginas de SPEC013. Sin migraciones ni cambios de datos.
- **RNF5** — El logo es original y no usa marcas ni símbolos de Sony o PlayStation.

## Criterios de aceptación
- **CA1** — El logo se ve en la cabecera, el panel y la pestaña, y se distingue a 16 px sobre claro y oscuro (navegador).
- **CA2** — Las seis páginas públicas muestran la cabecera nueva con su sección marcada, a 320, 375, 768 y 1280 px, en claro y en oscuro, sin desbordes (navegador).
- **CA3** — En la portada, ningún texto pierde el contraste AA por el dibujo. La animación se pausa con su botón y no se mueve con movimiento reducido (navegador).
- **CA4** — Buscar desde la portada lleva a los mismos resultados que antes (navegador).
- **CA5** — El tema elegido se conserva al recargar, y sin elección se sigue el del sistema, sin destello (navegador).
- **CA6** — RNF1 y RNF2 medidos, revisión de `ux-design` y verificación completa en verde.
- **CA7** — Producción: web desplegada y prueba del usuario en el ordenador y en el móvil.
- **CA8** — Tras usar "Saltar al contenido" o un índice del panel e ir a otra página, "atrás" muestra la página de la dirección (navegador).
- **CA9** — D8: a 1536 px o más, el ojo queda recortado por el borde de la ventana; en oscuro, el borde de la tarjeta se distingue del índigo; y la portada no desborda a 320 y 375 px con la letra al 200 % ni, a 320 px, con el espaciado de texto de WCAG 1.4.12 (navegador).
- **CA10** — D9: al navegar entre secciones, la píldora se desliza de la anterior a la nueva, los textos del menú se leen durante el recorrido y la cabecera sigue fija, en el ordenador y en el móvil, en claro y en oscuro. Con movimiento reducido, o si se navega con la página desplazada, aparece directamente en su sitio (navegador).

## Preguntas abiertas
Ninguna.
