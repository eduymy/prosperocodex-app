# SPEC026 — Alertas agrupadas
Estado: approved   ·   Depende de: SPEC005, SPEC013

## Contexto
`/alertas` enseña todas las alertas activas en una rejilla de tarjetas con imagen. Cada una caduca a los 7 días (D4 de SPEC005), así que no crece sin límite, pero el 29-12-2026 había 64 a la vez:

| Origen | Alertas |
|---|---|
| Apps nuevas de ProsperoStore | 26 |
| Vídeos de tres canales | 25 |
| Releases de GitHub | 13, con 4 de ShadowMountPlus y 4 de kraken-mount |

Muchas repiten el mismo aviso, todas ocupan lo mismo y cuesta ver qué hay nuevo desde la última visita. D6 de SPEC005 dejó la agrupación para cuando hubiera datos reales: ya los hay.

## Objetivo
Ver de un vistazo lo importante y lo nuevo, en una página que siga siendo manejable aunque se añadan fuentes, sin perder ninguna alerta.

## Decisiones
Aprobadas por el usuario el 29-12-2026, con la maqueta de `ux-design`.

- **D1 — Qué se agrupa.** Las apps nuevas de un mismo catálogo ("26 apps nuevas en ProsperoStore") y las releases de un mismo repositorio (toda alerta de GitHub, también las marcadas "Exploit o HEN"), con la más reciente a la vista y las demás dentro. A partir de dos. Los vídeos no se agrupan: cada uno cuenta algo distinto.
- **D2 — Destacadas.** Hasta 8 tarjetas con imagen, las de mayor puntuación. Un grupo de releases cuenta como una, con su puntuación más alta. Un grupo de apps no se destaca nunca.
- **D3 — El resto, en filas por día.** "Hoy", "Ayer" y después la fecha, de lo más nuevo a lo más antiguo. Cada fila lleva el tipo, el título, la fuente, la hora o la fecha y el firmware si lo tiene, con una miniatura pequeña. Un grupo se coloca en el día de su elemento más reciente. Lo destacado no se repite, y un día que se queda sin filas no aparece. Los días se cuentan en hora peninsular española, y la edad se escribe como ahora ("hace 5 horas").
- **D4 — Los avisos de riesgo no se esconden.** Si un grupo de releases contiene alguno, su etiqueta se ve con el grupo cerrado, y dice cuántos hay. ShadowMountPlus tenía 3 avisos entre sus 4 releases: sueltos eran cuatro filas casi iguales.
- **D6 — Los días antiguos, plegados.** Se ven los cuatro días más recientes con filas. Los anteriores quedan tras un botón que dice cuántas alertas hay.
- **D7 — Lo de hoy, arriba.** Una línea resume las novedades del día ("Hoy hay 5 novedades: 2 vídeos, 2 releases y 1 app"), y lo de hoy lleva una marca.
- **D5 — Se agrupa al mostrar.** Los datos, la caducidad y la API no cambian. No hay migración.

## Alcance
**Dentro**: `/alertas` y el bloque de alertas de la portada.

**Fuera**: la caducidad, las fuentes, la puntuación, `GET /api/alerts`, el panel y agrupar vídeos que hablan del mismo suceso.

## Requisitos funcionales
- **RF1 — Agrupación.** Según D1 y D4, con una función pura. El grupo dice cuántas alertas tiene, y se abren sin salir de la página y sin JavaScript. Cada alerta conserva su enlace, su fuente y su fecha.
- **RF2 — Página.** Según D2 y D3. Con pocas alertas (8 o menos tras agrupar) no hay lista, solo tarjetas.
- **RF3 — Filtro por tipo.** Se conserva `?tipo=`, con el número de alertas de cada tipo (alertas, no grupos). Al filtrar se aplica la misma presentación, salvo en "App homebrew nueva", que enseña las apps en filas sin agrupar.
- **RF4 — Portada.** Las 5 primeras, ya agrupadas, para que un solo proyecto no las ocupe.
- **RF5 — Movimiento.** Tarjetas y filas aparecen al entrar en pantalla, como ahora (D11 de SPEC022).

## Requisitos no funcionales
- **RNF1** — WCAG 2.2 AA, 320 px sin desbordes y orden de lectura igual al visual. Los días son encabezados.
- **RNF2** — `/alertas` y la portada, por debajo de 177,6 KB de primera carga, y CLS por debajo de 0,1.
- **RNF3** — Con los datos del 29-12-2026, la página mide menos de la mitad que hoy en el móvil y menos de dos tercios en el ordenador, con todo plegado.

## Criterios de aceptación
- **CA1** — Tests de la agrupación: apps por catálogo, releases por repositorio, avisos de riesgo a la vista, días, un solo elemento sin agrupar, puntuación y fecha del grupo (vitest).
- **CA2** — Con una copia de los datos reales, hay 8 destacadas como mucho, ninguna alerta falta ni se repite, y los días están en orden (vitest y navegador).
- **CA3** — Los grupos se abren con ratón, teclado y sin JavaScript (navegador).
- **CA4** — Los filtros funcionan como antes, y el número de cada uno coincide con lo que enseña (navegador).
- **CA5** — RNF1–RNF3 medidos, revisión de `ux-design` y verificación completa en verde.
- **CA6** — Producción y prueba del usuario.

## Preguntas abiertas
Ninguna.
