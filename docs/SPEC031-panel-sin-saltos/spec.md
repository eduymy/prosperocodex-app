# SPEC031 — Panel sin saltos
Estado: in-progress   ·   Depende de: SPEC011, SPEC020, SPEC021, SPEC029, SPEC030

## Contexto
Muchas acciones del panel sacan al administrador de donde está. "Editar" lleva a un formulario que queda debajo de toda la matriz, y otras acciones vuelven al principio de la página. El usuario pidió el 30-12-2026 revisar dónde conviene una ventana en lugar de ir de una sección a otra.

## Objetivo
Terminar cada acción en el mismo sitio donde se empezó.

## Decisiones
- **D1 — Ventana solo para editar** (usuario, 30-12-2026). Es la de "Corregir" (D6 de SPEC029). Lo que se decide con un botón se queda en su fila.
- **D2 — Los tres bloques y antes de la guía** (usuario, 30-12-2026): editar herramientas, no volver arriba y repos sensibles.
- **D3 — Cambia SPEC021.** "Nueva entrada" deja de estar plegada bajo la matriz (RF5) y un sensible pendiente se decide también en Repos (D3). Los sensibles siguen de uno en uno (D3 de SPEC030). El tope de JS del panel es el general, 177,6 KB.
- **D4 — Los enlaces actuales siguen valiendo**: `/admin/firmware?editar=…` y sin JavaScript.

## Alcance
**Dentro**: colas de detectados, señales y desfasadas; Firmware; Repos; alertas y fuentes de Ajustes.

**Fuera**: la web pública, la base de datos, los formularios de Ajustes que ya se editan en su sitio, "Revisar la señal" y la navegación normal (bandeja, pestañas, paginación, historial).

## Requisitos funcionales
- **RF1 — Editar en ventana.** "Editar antes" y "Editar" en las colas, "Editar la entrada" en su aviso, y "Editar" y "Nueva entrada" en Firmware. "Nueva entrada" se abre con un botón encima de la matriz. Al cerrar se vuelve al mismo punto. Un error deja la ventana abierta con lo escrito.
- **RF2 — Seguir en la fila.** Al ocultar o mostrar una alerta, reverificar o borrar una entrada, restaurar un descarte, cambiar canales y catálogos, y en Repos guardar la categoría, dejar de seguir, ignorar o aprobar. La página no vuelve arriba y el resultado se ve junto a la fila. Si la fila desaparece, se sigue en la lista.
- **RF3 — Sensibles en su fila.** En Repos, un sensible pendiente se decide en un desplegable con su descripción completa y sus topics, sin perder la búsqueda ni la página.

## Requisitos no funcionales
- **RNF1** — WCAG 2.2 AA: el foco va a la ventana y vuelve a su botón o a su fila, y el resultado se anuncia. 320 px sin desbordes.
- **RNF2** — Sin migraciones ni dependencias nuevas. Se conservan las comprobaciones de permisos y de datos cambiados, y la auditoría.

## Criterios de aceptación
- **CA1** — Cada acción de RF1 se guarda, falla y se cancela sin salir de su pantalla (navegador).
- **CA2** — Tras cada acción de RF2, la fila o su lista sigue a la vista y el resultado se lee ahí, a 375 y 1280 px.
- **CA3** — Un sensible se aprueba y se ignora desde Repos conservando la búsqueda y la página.
- **CA4** — Los enlaces de D4 funcionan, también sin JavaScript.
- **CA5** — Verificación completa en verde y revisión de `ux-design`.
- **CA6** — Producción y prueba del usuario.

## Preguntas abiertas
Ninguna. Aprobada por el usuario el 30-12-2026.
