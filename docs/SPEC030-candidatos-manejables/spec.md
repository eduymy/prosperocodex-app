# SPEC030 — Candidatos manejables
Estado: in-progress   ·   Depende de: SPEC002, SPEC005, SPEC016, SPEC020

## Contexto
El 30-12-2026 la cola de candidatos tiene 648 repos pendientes y se decide de uno en uno; en bloque solo se puede ignorar. Al repetir las búsquedas sin credenciales salen, aproximadamente:

| Origen | Candidatos | Qué son |
|---|---|---|
| Catálogo de ProsperoStore | 330 | Homebrew de PS5 que ya pasa por un catálogo. Entran todos, sin mirar las estrellas |
| Búsquedas en GitHub | 230 | Desde 10 estrellas. Casi todos mencionan PS5, pero hay librerías ajenas a la scene y cebos con pinta de malware ("jailbreak 2026 pre-configured environment") |
| Enlaces en vídeos | 90 (por diferencia) | Sin descripción ni estrellas |

Con 50 estrellas o más, de las búsquedas quedan unos 120.

## Objetivo
Que la cola solo tenga lo que de verdad necesita a una persona, y que se despache en minutos.

## Decisiones
Del usuario, el 30-12-2026:
- **D1 — Los repos de ProsperoStore se siguen solos**, sin pasar por la cola.
- **D2 — El resto entra en la cola desde 50 estrellas**, venga de una búsqueda o de un vídeo. Lo demás queda en espera: no cuenta como pendiente y entra solo si llega a 50.
- **D3 — Lista en bloque**: casillas para aprobar o ignorar varios a la vez, con la categoría sugerida en cada uno y editable. Los sensibles se siguen decidiendo de uno en uno.
- **D4 — Orden**: justo después de SPEC028 y antes de SPEC029.

Propuestas y aprobadas por el usuario el 30-12-2026:
- **D5 — Excepción por contenido legal** (regla de dominio 5). De ProsperoStore no se siguen solas las tiendas ni las apps de descargas (por ejemplo, las que usan servicios de *debrid*): van a la cola como sensibles, sin mínimo de estrellas. Son unas 10 o 20. Los términos que las detectan se editan en el panel.
- **D6 — Categoría según el catálogo.** Los emuladores van a "Emuladores", las utilidades y lo demás a "Herramientas", y los juegos y ports, que son casi la mitad, a una categoría nueva, "Juegos y ports".
- **D7 — El radar no se llena.** Una app seguida por el catálogo aparece en el radar si declara firmware. Si no, no suma en "Firmware sin confirmar", que pasaría de 13 a cientos.
- **D8 — Solo se vuelve a leer lo que ha cambiado.** La ingesta de GitHub tarda casi 5 minutos con 57 repos y se corta a los 20. Con 390 no cabe. Las métricas se piden en lote para todos, y el README y las releases solo si el repo ha cambiado desde la última lectura, con un repaso completo cada 7 días.
- **D9 — Los cebos no llegan.** Un repo cuya descripción contiene una frase de la lista de cebos queda en espera, tenga las estrellas que tenga. La lista se edita en el panel.
- **D10 — Lo automático se puede deshacer.** Un repo seguido por el catálogo se deja de seguir desde el panel, y no vuelve a entrar.
- **D11 — El ranking va por páginas de 25** (usuario, 30-12-2026), también dentro de cada categoría, con la posición real de cada app. Con unos 350 repos, `/ranking` pasó a pesar 3,6 MB y a medir unos 80.000 px en el móvil. Los archivados van al final de la última página.

## Alcance
**Dentro**: descubrimiento, sincronización de catálogos, lectura de GitHub, cola de candidatos, `/admin/repos` y los ajustes de descubrimiento.

**Fuera**: el catálogo de temas, que tiene un solo repo; las alertas de apps nuevas, que no cambian; y juzgar con IA si un repo interesa.

## Requisitos funcionales
- **RF1 — Seguimiento automático.** Según D1, D5, D6 y D10. Se guarda de dónde viene cada repo seguido. Un repo ya ignorado no se sigue solo.
- **RF2 — En espera.** Según D2 y D9. Los candidatos sin estrellas ni descripción se completan en lote desde GitHub antes de decidir. Se pueden consultar y aprobar desde `/admin/repos`. Bajar el mínimo en los ajustes los devuelve a la cola.
- **RF3 — Lista en bloque.** Según D3, 25 por página, con descripción, estrellas, último cambio y enlace. Dice cuántos se han aprobado o ignorado y cuáles no, y el lote se puede deshacer. Los ignorados llevan motivo.
- **RF4 — Los 648 actuales.** Las mismas reglas se les aplican en la primera ejecución, sin que haya que tocarlos. Nada se borra.
- **RF5 — Ingesta.** Según D8. Un repo nuevo se lee entero la primera vez. Si no da tiempo, el resto sigue en la siguiente ejecución.
- **RF6 — Panel.** El inicio cuenta solo la cola, y el estado del sistema dice cuántos repos se han seguido solos en la última semana.

## Requisitos no funcionales
- **RNF1** — `github-sync` termina en menos de 12 minutos con 400 repos y sin acercarse a 1.000 peticiones por hora.
- **RNF2** — Sin coste. La estimación de firmware de los repos nuevos se reparte en varios días dentro del límite gratuito de Gemini.
- **RNF3** — Migración compatible con la web publicada y despliegue en dos pasos. Todo auditado y solo para el administrador (RLS).
- **RNF4** — `/ranking` y `/buscar` mantienen su presupuesto de JS y su CLS con 400 repos. El panel, WCAG 2.2 AA y 320 px sin desbordes.

## Criterios de aceptación
- **CA1** — Una app nueva del catálogo se sigue sola con su categoría; una tienda o una de descargas va a la cola como sensible; un repo ignorado no vuelve (pytest).
- **CA2** — Con 49 estrellas queda en espera, con 50 entra en la cola y un cebo no entra (pytest y pgTAP).
- **CA3** — Aprobar e ignorar en bloque, con categorías distintas, un sensible que no se deja marcar, un error parcial y deshacer el lote (pgTAP y navegador).
- **CA4** — Un repo sin cambios no pide README ni releases, y uno con cambios sí (pytest).
- **CA5** — "Firmware sin confirmar" no crece con las apps del catálogo (pgTAP).
- **CA6** — `/ranking` enseña 25 apps por página, en todas y por categoría; una página que no existe avisa y enseña la primera (vitest y navegador). RNF1 y RNF4 medidos, revisión de `ux-design` y verificación completa en verde.
- **CA7** — Producción: la cola baja de 648 a menos de 200 sin que el usuario toque nada, la ingesta termina a tiempo, y el usuario despacha una página en bloque.

## Preguntas abiertas
Ninguna.
