# SPEC025 — Buscador más ágil
Estado: in-progress   ·   Depende de: SPEC009, SPEC015

## Contexto
El buscador es un formulario nativo: funciona siempre, pero cada cambio obliga a pulsar "Buscar" y no ayuda a escribir. Hasta ahora se evitaba añadir JavaScript. El 29-12-2026 el usuario aclaró que le parece bien usarlo si mejora la web.

1. **Hay que saber escribir el nombre.** SPEC009 corrige erratas después de buscar, pero no ayuda antes.
2. **Los filtros no se aplican solos.** Se marcan, y después hay que volver a pulsar "Buscar".
3. **No se ve que está trabajando.** Al enviar, la página se queda igual hasta que llegan los resultados.

## Objetivo
Escribir menos, no repetir pulsaciones y saber siempre qué está pasando, sin perder lo que ya funciona sin JavaScript.

## Decisiones (aprobadas por el usuario el 29-12-2026)
- **D1 — Qué se sugiere.** Nombres de los repos seguidos y de los proyectos de la matriz del radar, con su categoría. Solo proyectos de los que hay fuentes: etaHEN, por ejemplo, se menciona en muchos textos pero hoy no se sigue, así que no saldría. No se sugieren preguntas ni lo que buscan otros visitantes.
- **D2 — Sin una petición por letra.** La lista es corta (unos 60 nombres). Se descarga una vez, al entrar en el campo, y se filtra en el navegador. No carga la base de datos ni gasta el límite de peticiones de SPEC018, y lo que se escribe no sale del navegador hasta enviar.
- **D3 — Elegir completa, no envía.** Se sustituye la palabra que se está escribiendo y se conserva el resto: "kst 9.00" pasa a "kstuff-ng 9.00". Se busca con Intro o con el botón.
- **D4 — Qué se aplica solo.** El orden, la fecha, el tipo de fuente y "Ocultar fuentes con alerta". La pregunta y el firmware se escriben, así que esperan a Intro o al botón.
- **D5 — JavaScript con presupuesto, no prohibido.** El límite sigue siendo el de siempre: 177,6 KB de primera carga. Las sugerencias se cargan al entrar en el campo, porque a la portada solo le quedan unos 2 KB. Sin dependencias nuevas.
- **D6 — Campos nuevos: "cápsula"** (elegida por el usuario entre tres propuestas el 29-12-2026, tras probar el buscador en producción). Pregunta, firmware y botón forman una sola pieza redondeada, con cada etiqueta dentro de su tramo. En el radar, la versión se ve en grande, en una cápsula centrada sobre el dibujo del logo, con las versiones habituales debajo. Los demás campos, también los del panel, toman el mismo estilo. El borde del tramo con foco deja aire a su alrededor: no toca ni el botón "Buscar" ni la línea que separa el firmware.

## Alcance
**Dentro**: el formulario de `/buscar` y el de la portada, el selector de firmware del radar y el estilo base de los campos de texto, desplegables y casillas, también en el panel.

**Fuera**: resultados mientras se escribe, historial de búsquedas, sugerencias en el panel y cambios en la función de búsqueda.

## Requisitos funcionales
- **RF1 — Sugerencias.** Según D1–D3. Desde dos letras, hasta seis, sin distinguir mayúsculas, acentos ni guiones. Primero los nombres que empiezan así y después los que lo contienen. Si la lista no se puede cargar, el campo funciona como hoy.
- **RF2 — Filtros al momento.** Según D4. La dirección cambia con cada filtro, se puede compartir, y "atrás" vuelve al filtro anterior. No se pierden el foco, el desplegable abierto, la posición de la página ni lo que haya escrito sin enviar.
- **RF3 — Indicador.** Al buscar o cambiar un filtro, los resultados anteriores se atenúan y se lee "Buscando…". Solo aparece si tarda más de 200 ms, para que no parpadee. Si se cambian varios filtros seguidos, manda el último.
- **RF5 — Campos.** Según D6, en claro y oscuro, con los estados de reposo, foco, con texto, error y buscando. En el móvil, el primer resultado no baja respecto a SPEC009.
- **RF4 — Sin JavaScript** todo sigue como en SPEC009: formulario nativo y botón "Buscar".

## Requisitos no funcionales
- **RNF1** — `/buscar` y la portada, por debajo de 177,6 KB de primera carga. El código de las sugerencias, por debajo de 5 KB, aparte.
- **RNF2** — WCAG 2.2 AA. Las sugerencias siguen el patrón *combobox* de ARIA: flechas, Intro, Escape y anuncio del número de opciones. El número de resultados se anuncia al cambiar un filtro.
- **RNF3** — En el móvil, la lista no queda tapada por el teclado ni desborda a 320 px.
- **RNF4** — Sin movimiento para quien lo tiene reducido, y CLS por debajo de 0,1.

## Modelo de datos / contratos
Sin migración. Una ruta nueva de solo lectura, `/api/search/names`, con caché, que se renueva al cambiar los repos o la matriz.

## Criterios de aceptación
- **CA1** — Al escribir "kst" sale kstuff-ng. Al elegirlo en "kst 9.00" queda "kstuff-ng 9.00", con ratón, teclado y pantalla táctil (navegador).
- **CA2** — Tests del filtrado y del reemplazo: orden, acentos, guiones, palabra en medio de la frase y texto sin coincidencias (vitest).
- **CA3** — Escribir una pregunta entera hace una sola petición de nombres (navegador).
- **CA4** — Marcar un filtro cambia los resultados y la dirección sin pulsar "Buscar", y conserva foco, desplegable y texto. "Atrás" lo deshace (navegador).
- **CA5** — Con la red lenta se ve "Buscando…", y con varios cambios seguidos el resultado es el del último (navegador).
- **CA6** — Con JavaScript desactivado, o si falla la lista de nombres, el buscador funciona como en SPEC009 (navegador).
- **CA9** — Los campos siguen la propuesta A, con separación visible entre el borde del foco y lo que tiene al lado, a 320, 375, 768 y 1280 px (navegador y usuario).
- **CA7** — RNF1–RNF4 medidos, revisión de `ux-design` y verificación completa en verde.
- **CA8** — Producción y prueba del usuario.

## Preguntas abiertas
Ninguna.
