# SPEC029 — Qué revisar cuando sale un firmware
Estado: in-progress   ·   Depende de: SPEC011, SPEC020, SPEC028

## Contexto
Cuando Sony publica un firmware hay que repasar a mano las herramientas cuyo máximo se queda por debajo, por si alguna ya lo admite. El panel solo ayuda si una release declara otro rango (cola de señales) o si el dato tiene más de 30 días (desfasadas). Con los datos del 30-12-2026, 25 de las 38 herramientas no llegan a la 14.42.

## Objetivo
Que el panel enseñe esa lista y se despache con pocos clics.

## Decisiones
- **D1 — Solo una propuesta.** Nada cambia la matriz sin que lo decida una persona.
- **D2 — "Sin soporte" es que nadie lo ha declarado**, no que se haya comprobado que no funciona.
- **D3 — Sin "posible parche"** (usuario, 30-12-2026). La idea original incluía detectar parches en releases y vídeos. Se descarta con el estado "Parcheado" (D10 de SPEC028).
- **D4 — Orden** (usuario, 30-12-2026): después de SPEC028 y SPEC030, y antes de la guía y del lanzamiento.
- **D5 — "Sigue sin soporte"** (usuario, 30-12-2026) es el nombre del botón, en lugar de "Sigue igual", que se entendía peor y ya se usa en la cola de desfasadas para reverificar un dato.
- **D6 — "Corregir" en una ventana** (usuario, 30-12-2026, al probarla): se edita sobre la propia lista, sin ir a la página de Firmware, donde el formulario queda debajo de toda la matriz.

## Alcance
**Dentro**: una cola nueva en `/admin/revisar` y su aviso en el inicio del panel.

**Fuera**: la web pública, la API, la ingesta y detectar el último firmware de Sony, que lo pone el administrador (D3 de SPEC011).

## Requisitos funcionales
- **RF1 — Lista.** Las entradas de la matriz cuyo máximo es menor que el último firmware. Las que tienen "en adelante" no entran. Se calcula al consultar, así que aparece al cambiar el último firmware en Ajustes. Cada una enseña su rango, su última release y su fuente.
- **RF2 — Acciones.** "Sigue sin soporte" la quita hasta el siguiente firmware, sin tocar la fecha de verificación, y se puede aplicar en lote. "Corregir" abre la entrada en una ventana sobre la lista (D6). Las dos se deshacen o corrigen como en las demás colas.
- **RF3 — Bandeja.** El inicio del panel enseña cuántas quedan, sin contarlo como fallo.
- **RF4 — Auditoría.** Cada decisión queda en el historial.

## Requisitos no funcionales
- **RNF1** — Solo la ve el administrador (RLS). Migración compatible con la web publicada y despliegue en dos pasos.
- **RNF2** — WCAG 2.2 AA y 320 px sin desbordes. Sin IA ni llamadas nuevas a servicios externos.

## Criterios de aceptación
- **CA1** — pgTAP: la lista incluye y excluye lo que dice RF1, "Sigue sin soporte" dura hasta el siguiente firmware y nadie más la ve.
- **CA2** — La cola se recorre de una en una y en lote, y se deshace (navegador).
- **CA3** — Verificación completa en verde y revisión de `ux-design`.
- **CA4** — Producción y prueba del usuario.

## Preguntas abiertas
Ninguna. Aprobada por el usuario el 30-12-2026.
