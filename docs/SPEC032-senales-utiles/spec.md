# SPEC032 — Señales útiles
Estado: in-progress   ·   Depende de: SPEC011, SPEC020, SPEC023

## Contexto
La cola de señales avisa de cualquier release cuyo rango no sea idéntico al de la matriz. Dos casos reales del 30-12-2026 que hubo que descartar a mano:

| La matriz dice | La release declara | Por qué sobra |
|---|---|---|
| hasta 14.42 | 1.00 – 14.42 | Es lo mismo: 1.00 es el primer firmware. |
| 13.60 – 14.42 | 14.00 – 14.42 | La matriz ya cubre ese rango. |

Además, "Aplicar" sustituye el rango. En el segundo caso habría dejado 14.00 – 14.42 y se habría perdido 13.60.

## Objetivo
Que solo llegue a la cola lo que amplía la matriz, y que aplicar una señal nunca quite firmwares.

## Decisiones
- **D1 — Una señal solo cuenta si declara algún firmware que la matriz no cubre.** Sin mínimo equivale a "desde 1.00". Sin máximo equivale a "hasta el último firmware publicado".
- **D2 — Una release que declara menos no avisa.** Las notas suelen nombrar solo lo nuevo. Si una herramienta deja de admitir un firmware, no saldrá en esta cola y habrá que corregirlo a mano.
- **D3 — "Aplicar" amplía.** El rango nuevo va del menor mínimo al mayor máximo de los dos. Para reducirlo está "Editar antes".
- **D4 — Si entre los dos rangos queda un hueco, no se aplica directamente.** Con 4.00 – 9.00 y 13.00 – 14.00, unirlos afirmaría que funciona en 10.00. Solo se ofrecen "Editar antes" y descartar. No hay una lista de todos los firmwares publicados, así que cuenta como hueco cualquier separación en la que quepa una versión: 13.60 y 14.00 también se revisan a mano.

## Alcance
**Dentro**: la vista `firmware_signals` y, con ella, la cola, los contadores, los avisos de la matriz y el "Pendiente de revisar" de la web pública; y lo que guarda "Aplicar".

**Fuera**: cómo se lee el rango de una release, lo detectado sin entrada en la matriz y los descartes ya hechos, que se conservan.

## Requisitos funcionales
- **RF1** — `firmware_signals` devuelve solo las señales de D1. Mantiene sus columnas, su orden y el resto de condiciones.
- **RF2** — Las entradas antiguas en "Sin soporte" siguen recibiendo todas las señales: ahí un rango cubierto sí es una novedad.
- **RF3** — "Aplicar" y "Editar antes" proponen el rango de D3. La cola enseña cómo queda antes de guardar.
- **RF4** — Con un hueco (D4), la cola lo explica y no ofrece "Aplicar". El servidor también se niega.

## Requisitos no funcionales
- **RNF1** — Migración compatible con la web desplegada. JS por debajo de 177,6 KB por ruta.

## Criterios de aceptación
- **CA1** (pgTAP) — Los dos casos del contexto no salen. Sí salen 13.60 – 14.60 y 12.00 – 14.42 frente a 13.60 – 14.42. "14.00 en adelante" sale solo si la matriz no llega al último firmware.
- **CA2** (pgTAP) — Una entrada en "Sin soporte" mantiene sus señales, y lo descartado sigue descartado.
- **CA3** (vitest, navegador) — Aplicar 14.00 – 14.60 sobre 13.60 – 14.42 deja 13.60 – 14.60.
- **CA4** (vitest, navegador) — Con un hueco no se puede aplicar directamente, tampoco desde una pestaña antigua.
- **CA5** (producción) — Las señales ya cubiertas desaparecen de la cola sin tocarlas.

## Preguntas abiertas
Ninguna. D1 a D4, aprobadas por el usuario el 30-12-2026.
