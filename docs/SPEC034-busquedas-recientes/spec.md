# SPEC034 — Búsquedas recientes
Estado: in-progress   ·   Depende de: SPEC009, SPEC025

## Contexto
`/buscar` sin consulta solo enseña un párrafo de ayuda. SPEC025 dejó fuera el historial de búsquedas.

## Objetivo
Repetir una búsqueda reciente con un clic y dar contenido útil a la página vacía, sin guardar nada fuera del navegador.

## Decisiones (aprobadas por el usuario el 31-12-2026)
- **D1 — `localStorage`.** Sin cookies ni base de datos. Lo guardado no se envía al servidor.
- **D2 — Solo en `/buscar` sin consulta.** Ni en la portada ni en el desplegable de sugerencias.
- **D3 — Se guarda el texto y el firmware**, sin orden ni filtros.

## Alcance
**Dentro**: la página `/buscar`.

**Fuera**: historial en el desplegable, búsquedas de otros visitantes, sincronizar entre dispositivos y guardar filtros.

## Requisitos funcionales
- **RF1** — Se guarda cada búsqueda válida que llega a mostrar resultados o el aviso de que no los hay, también desde la portada o un enlace. No se guarda si hay un error de validación o si el buscador no está disponible. Cambiar un filtro no añade nada.
- **RF2** — Se guardan 5, de la más reciente a la más antigua. Una repetida (mismo firmware y mismo texto, sin distinguir mayúsculas ni espacios sobrantes) sube al primer puesto.
- **RF3** — Debajo del texto de ayuda sale "Tus últimas búsquedas", solo si hay alguna, con la nota "Se guardan solo en este navegador."
- **RF4** — Pulsar una la repite sin filtros. Cada una se puede quitar, y "Borrar todo" las quita todas sin confirmación.
- **RF5** — Sin JavaScript, con `localStorage` bloqueado o con datos corruptos, la página queda como hoy.

## Requisitos no funcionales
- **RNF1** — `/buscar` por debajo de 177,6 KB de primera carga y CLS por debajo de 0,1. Sin dependencias nuevas.
- **RNF2** — WCAG 2.2 AA. Cada botón de quitar dice qué quita. Al quitar una, el foco pasa a la siguiente o, si no quedan, al campo.

## Modelo de datos / contratos
Sin migración. Una clave de `localStorage` con una lista JSON de `{ q, fw }`, que se valida al leerla.

## Criterios de aceptación
- **CA1** (vitest) — Límite de 5, repetidas, mismo texto con distinto firmware, quitar una, JSON corrupto y textos demasiado largos.
- **CA2** (navegador) — Tras seis búsquedas quedan las cinco últimas, también al recargar, y la hecha desde la portada está entre ellas.
- **CA3** (navegador) — Un filtro no añade nada y un error de firmware no se guarda.
- **CA4** (navegador) — Repetir, quitar y borrar todo funcionan con ratón y teclado, según RNF2.
- **CA5** (navegador) — Con `localStorage` bloqueado o JavaScript desactivado, el buscador funciona sin errores.
- **CA6** — RNF1 medido, revisión de `ux-design` y verificación completa en verde.
- **CA7** — Producción y prueba del usuario.

## Preguntas abiertas
Ninguna. La nota de privacidad de SPEC018 mencionará este almacenamiento.
