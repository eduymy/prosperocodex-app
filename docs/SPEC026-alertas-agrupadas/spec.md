# SPEC026 — Alertas agrupadas
Estado: in-progress   ·   Depende de: SPEC005, SPEC013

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
- **D3 — Todas, en filas por día.** "Hoy", "Ayer" y después la fecha, de lo más nuevo a lo más antiguo. Cada fila lleva el tipo, el título, la fuente, la hora o la fecha y el firmware si lo tiene, con una miniatura pequeña. Un grupo se coloca en el día de su elemento más reciente, y el de apps va al final del día, porque abierto es largo. Lo destacado sale también en su día, con la etiqueta "Destacada", para que cada día esté completo (usuario, 30-12-2026; antes no se repetía y un enlace llevaba arriba). La lista tiene su propio título y queda bien separada de las destacadas. Un día sin alertas no aparece. Los días se cuentan en hora peninsular española, y la edad se escribe como ahora ("hace 5 horas").
- **D4 — Los avisos de riesgo no se esconden.** Si un grupo de releases contiene alguno, su etiqueta se ve con el grupo cerrado, y dice cuántos hay. ShadowMountPlus tenía 3 avisos entre sus 4 releases: sueltos eran cuatro filas casi iguales.
- **D6 — Los días antiguos, plegados.** Se ven los cuatro días más recientes con filas. Los anteriores quedan tras un botón que dice cuántas alertas hay. Si entre ellas hay avisos de riesgo, el botón dice cuántos (D4).
- **D7 — Lo de hoy, arriba.** Una línea resume las novedades del día ("Hoy hay 5 novedades: 2 vídeos, 2 releases y 1 app"), y lo de hoy lleva una marca. Es un enlace al día de hoy, que abre los grupos que tengan algo de hoy (usuario, 30-12-2026). Con un filtro puesto, lleva a la página sin él. Si no hay lista por días, es solo texto.
- **D5 — Se agrupa al mostrar.** Los datos, la caducidad y la API no cambian. No hay migración.
- **D8 — Portada** (petición del usuario, 30-12-2026). Enseña 5 alertas en lugar de 3. Se quita la tarjeta "Buscar", porque el buscador ya está arriba, y las demás siguen el orden del menú: Alertas, Ranking y Radar.
- **D9 — La spec manda sobre la maqueta** (30-12-2026). La maqueta deja sueltos los avisos de riesgo de un repositorio, enseña un día sin filas y no pliega los días antiguos. Valen D1, D3, D4 y D6.
- **D10 — La página necesita JavaScript** (usuario, 30-12-2026), como el resto de la web (D6 de SPEC012): la lista llega después de la cabecera. Sin él, la página lo dice.
- **D11 — Máximo 2 destacadas por canal** (usuario, 30-12-2026). Un canal de YouTube que publica a menudo ocupaba la mitad de las destacadas. Entran sus dos vídeos con mayor puntuación y los demás se ven solo en su día, aunque queden menos de 8 destacadas. Con 8 unidades o menos no hay lista y se enseñan todos. En la portada solo se pasa de dos si no hay otras alertas para llegar a 5, antes de recurrir al grupo de apps.

## Alcance
**Dentro**: `/alertas`, el bloque de alertas de la portada y el orden de sus tarjetas (D8).

**Fuera**: la caducidad, las fuentes, la puntuación, `GET /api/alerts`, el panel y agrupar vídeos que hablan del mismo suceso.

## Requisitos funcionales
- **RF1 — Agrupación.** Según D1 y D4, con una función pura. El grupo dice cuántas alertas tiene, y se abren sin salir de la página, en HTML nativo. Cada alerta conserva su enlace, su fuente y su fecha.
- **RF2 — Página.** Según D2, D3 y D11. Con pocas alertas (8 o menos tras agrupar) no hay lista, solo tarjetas; el grupo de apps, si lo hay, va debajo como bloque. En el resumen de D7, lo que no es vídeo, release de GitHub ni app cuenta como "otras".
- **RF3 — Filtro por tipo.** Se conserva `?tipo=`, con el número de alertas de cada tipo (alertas, no grupos). Al filtrar se aplica la misma presentación, salvo en "App homebrew nueva", que enseña las apps en filas sin agrupar y sin destacadas.
- **RF4 — Portada.** Las 5 primeras, ya agrupadas, para que un solo proyecto no las ocupe. El grupo de apps va el último, y solo si no hay otras 5. Máximo por canal, según D11. Las tarjetas, según D8.
- **RF5 — Movimiento.** Tarjetas y filas aparecen al entrar en pantalla, como ahora (D11 de SPEC022).

## Requisitos no funcionales
- **RNF1** — WCAG 2.2 AA, 320 px sin desbordes y orden de lectura igual al visual. La lista y los días son encabezados.
- **RNF2** — `/alertas` y la portada, por debajo de 177,6 KB de primera carga, y CLS por debajo de 0,1.
- **RNF3** — Con los datos del 29-12-2026, la página mide menos de la mitad que hoy en el móvil y menos de dos tercios en el ordenador, con todo plegado.

## Criterios de aceptación
- **CA1** — Tests de la agrupación: apps por catálogo, releases por repositorio, avisos de riesgo a la vista, días, un solo elemento sin agrupar, puntuación y fecha del grupo (vitest).
- **CA2** — Con una copia de los datos reales, hay 8 destacadas como mucho, en la lista por días no falta ni se repite ninguna alerta, las destacadas llevan su etiqueta y los días están en orden (vitest y navegador).
- **CA3** — Los grupos se abren con ratón y teclado y, sin JavaScript, la página avisa de que hace falta (navegador).
- **CA4** — Los filtros funcionan como antes, y el número de cada uno coincide con lo que enseña (navegador).
- **CA7** — La portada enseña 5 alertas agrupadas y las tarjetas de Alertas, Ranking y Radar, en ese orden y sin la de Buscar (navegador).
- **CA8** — Ningún canal tiene más de 2 destacadas, tampoco con un filtro, y los demás vídeos siguen en la lista (vitest y navegador).
- **CA9** — El resumen de hoy lleva al día de hoy con sus grupos abiertos, con ratón y teclado, con y sin filtro (navegador).
- **CA5** — RNF1–RNF3 medidos, revisión de `ux-design` y verificación completa en verde.
- **CA6** — Producción y prueba del usuario.

## Preguntas abiertas
Ninguna.
