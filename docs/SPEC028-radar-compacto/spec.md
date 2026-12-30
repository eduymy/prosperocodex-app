# SPEC028 — Radar más compacto
Estado: done   ·   Depende de: SPEC013, SPEC023, SPEC025

## Contexto
Petición del usuario (30-12-2026). En `/firmware`:

- **El resumen de un firmware es muy largo.** Con `?fw=13.60` salen 30 herramientas verificadas, todas desplegadas, cada una con su release, su rango, su fecha y su fuente. Debajo va lo detectado automáticamente, que sí está plegado.
- **Lo más visual queda enterrado.** "Herramientas verificadas por versión" va detrás de "Última versión", del campo y del resumen.
- **Esa tabla es larga.** Tiene 18 filas, una por cada versión en la que cambia algún rango de la matriz, y crece con cada dato nuevo.

## Objetivo
Saber de un vistazo cuánto hay para cada firmware y, al consultar uno, qué funciona, sin recorrer una página larga y sin perder ningún dato ni su fuente.

## Decisiones
Aprobadas por el usuario el 30-12-2026, con la maqueta de `ux-design`.

- **D1 — Orden de la página.** El campo del firmware, compacto y con la última versión de Sony, su fecha y su fuente dentro; el resumen del firmware consultado, si lo hay; la gráfica por tramos; "Firmware sin confirmar"; y "Cómo funciona el radar", plegado. La tarjeta "Última versión" desaparece.
- **D2 — Resumen plegado por categorías.** Una línea por categoría con su número y los primeros nombres. Al abrirla están los mismos datos que hoy.
- **D3 — Lo que hay que saber no se esconde.** Con la categoría cerrada se ve si alguna herramienta está por confirmar o tiene el dato desfasado, y cuántas.
- **D4 — Gráfica por tramos.** Desde 13.x, un tramo por versión principal; antes, 10.x–12.x, 7.x–9.x, 4.x–6.x y 1.x–3.x. Van del más reciente al más antiguo, en barras con la misma escala: una parte llega hasta la versión del tramo con menos herramientas y otra, distinta también en la forma, hasta la que más. Un tramo sin versiones no aparece. Hoy son 6 en lugar de 18 filas.
- **D5 — El número de un tramo es un intervalo** ("13–16"), o una cifra si no varía. Un total daría a entender que todo funciona en cualquier versión del tramo.
- **D6 — Tramo abierto.** El del último firmware o, si se ha consultado uno, el suyo, con la versión marcada. Si la versión consultada no está en la lista, se abre su tramo sin marcar ninguna.
- **D7 — Sin botones de versión.** Se quitan los 18 que van bajo el campo: la gráfica, justo debajo, enlaza las mismas versiones. El campo sigue admitiendo cualquiera. También se quitan de la tarjeta de la portada (usuario, 30-12-2026, tras el cierre), que enlaza en su lugar "Ver las herramientas por versión".
- **D8 — El detalle, también plegado.** `/firmware/[version]` agrupa sus herramientas verificadas con las mismas categorías plegadas (D2, D3) y conserva todos sus datos. La matriz visual va también plegada, después de las categorías, porque abierta ocupaba unos 1.600 px.
- **D9 — "Firmware sin confirmar", más corto.** A la vista queda lo esencial, que no se sabe si funcionan, y la explicación completa va dentro del desplegable.
- **D10 — Dos estados: "Funciona" y "Por confirmar".** Una herramienta funciona en unas versiones y en otras no. "Parcheado" desaparece de la web y del panel. "Parcial" pasa a llamarse "Por confirmar": parece funcionar en ese firmware, pero no está confirmado al 100 %. No se pierde nada: a 30-12-2026 ninguna versión tiene parciales ni parcheadas. La maqueta es anterior a esta decisión.
- **D11 — "Sin soporte", a la vista.** Al consultar un firmware, una línea plegada al final dice cuántas herramientas de la matriz no llegan a él y, al abrirla, en qué versiones funciona cada una. Se dice "sin soporte" y no "no funciona", porque el dato es que nadie lo ha declarado.

## Alcance
**Dentro**: `/firmware`, con y sin `?fw=`, las listas de `/firmware/[version]`, y los nombres de los estados en toda la web y en el panel (D10).

**Fuera**: los datos y las funciones del radar, la forma de la matriz visual del detalle, la API (conserva sus campos y valores) y el resto del panel. La BD sigue admitiendo los tres valores: no hay migración.

## Requisitos funcionales
- **RF1 — Tramos.** Según D4 a D6, con una función pura a partir del resumen actual de la matriz. Cada versión conserva sus cuentas (verificadas, funcionan y por confirmar) y su enlace al detalle.
- **RF2 — Resumen por categorías.** Según D2, D3 y D8, en el orden actual de las categorías. En el detalle, lo pendiente de revisar sigue aparte. Se conservan el recuento por estado, los avisos, lo detectado automáticamente aparte y marcado "Sin verificar", y el enlace al detalle.
- **RF3 — Orden y campo.** Según D1, D7 y D9. El último firmware de Sony mantiene su fecha de comprobación y su fuente.
- **RF5 — Estados.** Según D10, en el radar, el detalle, su matriz visual, el buscador y el formulario del panel, que ofrece solo los dos. Si quedara alguna entrada parcheada, no se enseña como que funciona.
- **RF6 — Sin soporte.** Según D11, en el resumen y en el detalle, por categorías. No suma en ninguna cuenta de lo que funciona, y no sale para un firmware posterior al último.
- **RF4 — Sin datos o con error.** Un firmware sin herramientas, posterior al último o mal escrito, y el radar no disponible, siguen explicándose como hoy. Los enlaces a `/firmware` y a cada versión, desde cualquier página, siguen funcionando.

## Requisitos no funcionales
- **RNF1** — WCAG 2.2 AA y 320 px sin desbordes. Los datos de la gráfica se leen también en texto, y nada depende solo del color.
- **RNF2** — HTML nativo para plegar. `/firmware` por debajo de 177,6 KB de primera carga (hoy 146,0) y CLS por debajo de 0,1, también al llegar el resumen.
- **RNF3** — Con los datos de producción del 30-12-2026 y todo plegado, `/firmware?fw=13.60` mide menos de la mitad que hoy en el móvil y en el ordenador.

## Criterios de aceptación
- **CA1** — Tests de los tramos: límites, intervalo, tramo de una sola versión, tramo vacío, versión principal nueva, tramo abierto y versión que no está en la lista (vitest).
- **CA2** — Las versiones de los tramos y las herramientas del resumen son las mismas que antes, con las mismas cuentas y fuentes (vitest y navegador).
- **CA3** — Una herramienta por confirmar o con el dato desfasado se advierte con su categoría cerrada, en el resumen y en el detalle (navegador).
- **CA4** — En las dos páginas, categorías y tramos se abren con ratón y teclado, y el enlace de cada versión lleva a su detalle (navegador).
- **CA5** — Los casos de RF4 se ven como antes (navegador).
- **CA8** — "Parcial" y "Parcheado" no aparecen en la web ni en el panel, y `/api/firmware` conserva su contrato (vitest y navegador).
- **CA9** — Para cada versión, las verificadas más las que no tienen soporte suman las herramientas de la matriz, y cada una enseña su rango (vitest y navegador).
- **CA6** — RNF1–RNF3 medidos, revisión de `ux-design` y verificación completa en verde.
- **CA7** — Producción y prueba del usuario.

## Preguntas abiertas
Ninguna.
