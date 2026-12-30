# SPEC027 — Guía de uso
Estado: in-progress   ·   Depende de: SPEC009, SPEC023, SPEC025, SPEC026, SPEC028

## Contexto
Quien llega nuevo no sabe qué significan la vigencia, los rangos de firmware o los estados del radar, ni que puede escribir su firmware en la pregunta. Era el punto 8 de SPEC018 (D5); el usuario pidió el 29-12-2026 hacerla antes del lanzamiento, en una spec propia.

## Objetivo
Que alguien que no conoce la web sepa, en dos minutos, qué hay en cada sección, encontrar qué funciona en su consola y cuánto fiarse de cada dato.

## Decisiones
Aprobadas por el usuario el 29-12-2026.

- **D1 — Una sola página, `/guia`**, corta y con índice, enlazada desde el pie de todas las páginas públicas y desde "Qué ofrece" en la portada. No va en el menú, que en el móvil no tiene sitio.
- **D2 — Dos partes** (la primera, a petición del usuario, 29-12-2026).

  **"Qué hay en Prospero Codex"**: para qué sirve cada sección, en una o dos frases, con su enlace y cada cuánto se actualiza: Inicio, Buscar, Alertas, Ranking y Radar.

  **"Cómo se usa"**, por preguntas del visitante:
  1. "¿Qué funciona en mi PS5?": dónde se mira el firmware en la consola, y el radar.
  2. "¿Cómo busco?": escribir el firmware en la pregunta, sugerencias, filtros y corrección de erratas.
  3. "¿Me puedo fiar de este dato?": fecha, "verificado", "Desfasada", "Activo", "Versión de prueba", "Otro firmware" y "Estimado por IA" (el rango de firmware lo dedujo un modelo al leer la fuente, porque no estaba escrito de forma clara: conviene comprobarlo).
  4. "¿Qué hay nuevo?": alertas y sus tipos.
  5. "¿Qué proyectos están más vivos?": cómo leer el ranking.
- **D3 — Se enseña con las piezas reales.** Las insignias y los estados son los mismos componentes de la web, no capturas: no se quedan antiguos. Cada apartado termina con un enlace que lleva a probarlo.
- **D4 — No explica cómo hacer un jailbreak** ni recomienda ninguno. Enseña a leer la web y remite a las fuentes. Avisa de que actualizar el firmware puede no tener vuelta atrás.
- **D5 — "Alerta" pasa a "Versión de prueba"** (usuario, 29-12-2026). Es lo que significa en un resultado, y así no se confunde con la sección Alertas. Cambia en la insignia y en el filtro ("Ocultar versiones de prueba"); el valor guardado y la API no cambian.
- **D6 — Vale el código de la consola** (usuario, 29-12-2026). La PS5 enseña "26.07-14.20.00", y lo natural es copiarlo entero: hoy el radar da error y el buscador propone el firmware 26.07. El radar y el buscador entienden el código y se quedan con lo que va detrás del guion, a la vista.

## Alcance
**Dentro**: la página, sus enlaces y un pie común en las páginas públicas.

**Fuera**: "Acerca de", privacidad y licencia (SPEC018), recorridos guiados, vídeos y versión en inglés.

## Requisitos funcionales
- **RF1 — Página.** Según D1–D4, con enlaces directos a cada apartado.
- **RF2 — Enlaces de ayuda.** El radar y el buscador enlazan al apartado de la guía que explica sus estados.
- **RF3 — Ejemplos.** Los enlaces de prueba usan búsquedas y firmwares que siguen dando resultado aunque cambien los datos.
- **RF4 — Pie común.** El mismo en todas las páginas públicas, preparado para los enlaces de SPEC018.
- **RF5 — Nombre del estado.** Según D5, en toda la web y en el panel.
- **RF6 — Código de la consola.** Según D6, en el radar, en el campo de firmware y en la pregunta del buscador, y en `/api/search`. "14.20.00" también vale en los campos de firmware; en la pregunta solo si se habla de firmware, porque puede ser la versión de un programa. Se acepta la coma ("14,20"), que es lo que escribe el teclado numérico del iPhone en español, y en los campos también el código sin guion ("26.07.14.20.00"), que ese teclado no tiene.

## Requisitos no funcionales
- **RNF1** — Sin JavaScript propio, y WCAG 2.2 AA a 320 px, en claro y oscuro.
- **RNF2** — Los textos los revisa el usuario antes de publicar.

## Criterios de aceptación
- **CA1** — Se llega a la guía desde el pie de todas las páginas públicas y desde la portada (navegador).
- **CA2** — Cada sección del menú tiene su explicación, y todo estado, insignia y tipo de alerta que enseña la web está explicado: un test falla si se añade una sección o un estado sin explicación (vitest).
- **CA3** — Los enlaces de prueba dan resultados (navegador y producción).
- **CA4** — RNF1 medido, revisión de `ux-design` y verificación completa en verde.
- **CA6** — "26.07-14.20.00" da el 14.20 en el radar y en el buscador, y "kstuff 1.05.00" no se toma por un firmware (vitest y navegador).
- **CA5** — Producción y visto bueno del usuario a los textos.

## Preguntas abiertas
Ninguna.
