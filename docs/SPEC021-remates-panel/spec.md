# SPEC021 — Remates del panel
Estado: done   ·   Depende de: SPEC007, SPEC011, SPEC020

## Contexto
SPEC020 dejó el panel en cinco secciones, con una bandeja y colas de revisión. Al probarlo y revisarlo salieron cuatro fallos que ya estaban antes y tres mejoras de diseño que no entraban en su alcance:

1. **Lote de candidatos**: `admin_ignore_candidates` acepta candidatos en cualquier estado. Con una lista desactualizada se puede ignorar uno ya aprobado, y su repo sigue en seguimiento.
2. **Señales ocultas**: "Reverificar hoy" y la edición de una entrada en la matriz ponen `verified_at` a hoy. La vista `firmware_signals` solo devuelve releases posteriores a esa fecha, así que las señales pendientes desaparecen sin aviso. La cola de desfasadas ya avisa, pero la matriz no.
3. **Página inexistente**: `/admin/repos?estado=pending&pagina=999` dice "No se han podido cargar los candidatos", como si fallara la base de datos.
4. **Aviso en el servidor**: `/buscar` registra "unstable value `new Date()` while prerendering".
5. **Firmware**: el formulario "Nueva entrada" ocupa la página aunque casi nunca se use, porque lo normal es confirmar lo detectado.
6. **Matriz en el móvil**: a 375 px, los botones de cada entrada quedan tras el desplazamiento horizontal.
7. **Pendientes en el móvil**: con 50 candidatos, la lista de Repos mide unos 13.700 px a 375 px, porque repite el formulario de aprobar en cada uno.

## Objetivo
Que ninguna acción del panel pierda información sin avisar, y que Firmware y Repos se usen bien desde el móvil.

## Decisiones (aprobadas por el usuario el 28-12-2026)
- **D1 — Reverificar con señales pendientes.** El botón "Reverificar hoy" se sustituye por un enlace a la señal, igual que en la cola de desfasadas, y el servidor también se niega.
- **D2 — Editar con señales pendientes.** Se permite, porque es una corrección a propósito, pero el formulario avisa antes de guardar de cuántas señales dejarán de verse y las enlaza.
- **D3 — Pendientes en el móvil.** La lista deja la casilla, el nombre, la descripción recortada y la actividad. Para aprobar uno se usa "Revisar", que abre ese candidato en su cola. En pantalla ancha no cambia nada. *(Cambia con SPEC031: un sensible pendiente se decide también en su fila de Repos.)*

## Alcance
**Dentro**: los siete puntos del contexto.

**Fuera**: cambiar la vista `firmware_signals` o el significado de `verified_at`, secciones o colas nuevas y cambios en la web pública, salvo el aviso de `/buscar`.

## Requisitos funcionales
- **RF1 — Lote seguro.** `admin_ignore_candidates` solo cambia candidatos en `pending` y devuelve cuántos ha cambiado. El panel lo dice cuando son menos de los marcados ("3 ignorados; 1 ya estaba resuelto") y no da por hecho nada si son cero.
- **RF2 — Reverificar y editar.** Según D1 y D2. La comprobación se hace en el servidor en el momento de guardar.
- **RF3 — Página fuera de rango.** En las listas de candidatos se muestra la primera página con un aviso, igual que en el historial.
- **RF4 — `/buscar` sin avisos.** La página se prerenderiza sin el aviso, sin cambiar los resultados, el filtro de fechas ni la caché.
- **RF5 — "Nueva entrada" plegada.** Se abre al pulsarla, al editar, al llegar desde "Editar antes" y cuando hay un error, sin perder lo escrito. *(Cambia con SPEC031: se abre en una ventana.)*
- **RF6 — Matriz en tarjetas.** En pantallas estrechas, cada entrada es una tarjeta con sus datos y sus botones a la vista. Es el mismo HTML con otra presentación, sin duplicar el contenido.
- **RF7 — Pendientes compactos en el móvil.** Según D3.

## Requisitos no funcionales
- **RNF1** — Migración aditiva y compatible con la web desplegada. Despliegue en dos pasos.
- **RNF2** — JS de primera carga del panel: 157,6 KB como máximo (hoy, 155,2 en `/admin/repos`). Sin islas de cliente nuevas.
- **RNF3** — WCAG 2.2 AA: teclado, foco, nombres accesibles por fila y 375 px sin desbordes.

## Modelo de datos / contratos
`admin_ignore_candidates(ids uuid[], reason text) returns int` mantiene su firma y sus errores. Solo se añade la condición `state = 'pending'`. Pasar un aprobado a ignorado sigue siendo cosa de `admin_unapprove_candidate`.

## Criterios de aceptación
- **CA1** — Ignorar en lote un pendiente y un aprobado solo cambia el pendiente. El aprobado y su repo quedan igual, y el aviso lo cuenta (pgTAP y navegador).
- **CA2** — Una entrada con señales pendientes no se puede reverificar desde la matriz, ni con el formulario enviado desde una pestaña antigua. Al editarla, sale el aviso antes de guardar (navegador).
- **CA3** — `?pagina=999` en las tres listas de candidatos muestra la primera página con el aviso (`next start`).
- **CA4** — El registro de `next start` queda sin avisos de `/buscar` tras cargarla con y sin filtros, y los resultados son los mismos (navegador).
- **CA5** — "Nueva entrada" está plegada y se abre en los cuatro casos de RF5. Los enlaces a `#editar` siguen llegando al formulario (navegador).
- **CA6** — A 375 px, los botones de la matriz se ven sin desplazarse de lado, y la lista de 50 pendientes mide menos de la mitad que hoy (navegador).
- **CA7** — RNF2 medido, revisión de `ux-design` y verificación completa en verde.
- **CA8** — Producción: migración aplicada, web desplegada y prueba del usuario.

## Preguntas abiertas
Ninguna.
