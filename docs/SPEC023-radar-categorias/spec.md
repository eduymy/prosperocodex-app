# SPEC023 — Radar con todas las categorías
Estado: done   ·   Depende de: SPEC002, SPEC011, SPEC016, SPEC017, SPEC020

## Contexto
El radar automático (SPEC017) solo admite los repos cuya categoría tiene un "tipo de radar": exploit, HEN o payload. En producción quedan fuera 44 de los 56 repos seguidos (emuladores, herramientas, red, temas, gestores de juegos y Store).

El usuario (29-12-2026) pidió que entren todos sin indicar ningún tipo. También avisó de que el firmware a veces solo se nombra en una release anterior.

**Medición del 29-12-2026**, con las releases y los README reales de 55 de los 56 repos (el otro cambió de nombre en GitHub) y las reglas de extracción actuales:

| Dónde está el rango | Repos |
|---|---|
| En una de las 10 últimas releases estables, que ya se leen hoy | 29 |
| Solo en el README, que ya se lee hoy | 7 |
| Solo en una release más antigua | 1 |
| Solo como máximo ("hasta 13.60"), que hoy se descarta | 4 |
| Lista de versiones en negrita que hoy no se reconoce (`BreadJS/elnino`, un exploit) | 1 |
| No se ha encontrado en ningún sitio | 13 |

- El radar ya usa la release más reciente **que declare un rango**, no la última a secas. Lo que falta es mirar más allá de las 10 últimas.
- En 3 de los 7 repos del README hay además un rango en una release antigua, que es mejor fuente (D6 de SPEC017).
- Las versiones preliminares no aportan ningún repo más.

## Objetivo
Que todos los repos seguidos estén en el radar, con su categoría y sin configurar nada, y que se aproveche el firmware que ya declaran en cualquier release o en el README.

## Alcance
**Dentro**: categorías del radar, lectura de todas las releases, rangos con solo máximo, listas de versiones, y los cambios del panel y de la web que se derivan.

**Fuera**
- Contar lo detectado como compatible. Sigue "sin verificar" hasta que el admin lo confirme.
- Las versiones preliminares como fuente (la medición no lo justifica).
- Las señales (`firmware_signals`) y el buscador (SPEC009).

## Decisiones
- **D1 — Entran todas las categorías** (usuario, 29-12-2026). Una categoría nueva entra sola. "Tipo de radar" desaparece del panel.
- **D2 — También los que no indican firmware** (usuario, 29-12-2026, opción B). Salen en "Firmware sin confirmar" y en la cola del panel. Con las mejoras de esta spec serían unos 13 repos, no 44. Los que no dependan del firmware se descartan con motivo, como hoy.
- **D3 — Se miran todas las releases, pero no se guardan todas** (propuesta del orquestador).
  - Se siguen guardando las 10 últimas. Si ninguna estable declara un rango, se guarda además la más reciente de las anteriores que sí lo declare.
  - Guardarlas todas serían unos 1.160 documentos en vez de unos 450, con más gasto de Gemini en `index` y releases viejas en el buscador, sin mejorar el radar.
  - Pedir 100 releases por página cuesta la misma llamada que pedir 10. Solo se piden más páginas si hace falta.
- **D4 — Siempre se muestra la última release** (usuario, 29-12-2026), aunque no indique firmware, para que se vea la información más actual.
  - Cada proyecto del radar enseña su última release estable: versión, fecha y enlace. También los verificados y los que están sin confirmar.
  - El firmware va aparte, con su propia fuente. Si no sale de la última release, se marca "según una release anterior", con su fecha y su enlace (o "según el README", como hoy).
  - Si el repo no tiene releases, se dice "sin releases", como en el ranking.
- **D5 — "Hasta 13.60" vale para todas las versiones hasta esa** (usuario, 29-12-2026).
  - Entra directamente y sale en todos los firmwares iguales o inferiores. Se muestra "hasta 13.60".
  - Nadie tiene que indicar un mínimo: tampoco al confirmarlo, que se hace con un clic como los demás. La matriz admite entradas sin mínimo.
  - Sigue "sin verificar" hasta que se confirma, igual que el resto de lo detectado.
- **D6 — El tipo es la categoría** (propuesta del orquestador). `firmware_compat.kind` pasa a admitir cualquier categoría. Los valores actuales (`exploit`, `hen`, `payload`) ya son categorías, así que no se toca ningún dato.

## Requisitos funcionales
- **RF1 — Vista y funciones.** Todos los repos seguidos y no archivados, con su categoría como tipo y su última release, según D1, D2, D4 y D5. La última release sale de `github_repos` (`latest_release_tag` y `latest_release_at`), que ya se actualiza en cada ingesta. La misma prioridad que en SPEC017: release y, si no hay, README. Se ordenan por el orden de las categorías.
- **RF2 — Matriz.** `firmware_compat.kind` referencia a `repo_categories`. `firmware_min` puede quedar vacío si hay máximo (D5); los dos vacíos no se admiten. No se puede borrar una categoría que use la matriz, y el panel lo explica.
- **RF3 — Ingesta de releases.** Según D3, con un tope de páginas por repo. Idempotente: si aparece una release nueva con rango, manda la nueva.
- **RF4 — Extracción.**
  - Se ignoran las marcas de Markdown (negrita y código) alrededor de las versiones.
  - Una lista de versiones tras "firmware" da un rango del mínimo al máximo.
  - Los documentos ya guardados se vuelven a analizar una vez, sin tocar lo estimado por el LLM si la regla nueva no encuentra nada.
  - **Insignias de shields.io** (ampliación pedida por el usuario el 29-12-2026, con la spec ya cerrada): el texto va en la dirección de la imagen y se lee de ahí, solo si la propia insignia habla de firmware o de PS5. No se leen otras imágenes.
- **RF5 — Web pública.** `/firmware`, `/firmware/[version]` y la portada agrupan por categoría, con su etiqueta. Cada proyecto muestra su última release y, aparte, el firmware con su fuente (D4 y D5). La gráfica de la matriz dibuja los rangos sin mínimo desde el principio del eje. Los textos dejan de hablar solo de exploits, HEN y payloads.
- **RF6 — Panel.**
  - "Tipo de radar" desaparece de Ajustes → Categorías.
  - Las colas de revisión y el formulario de la matriz usan las categorías.
  - En el formulario de la matriz el mínimo es opcional si hay máximo. Un rango "hasta X" se confirma con un clic.
  - Las colas muestran también la última release.
- **RF7 — Skills y docs.** `ps5-scene-domain` al día, y nota en SPEC017 (D4 y D5).

## Requisitos no funcionales
- **RNF1** — Despliegue en dos pasos. La migración es compatible con la web publicada, que solo conoce tres tipos: hasta el segundo paso no debe fallar ni mostrar etiquetas vacías. `radar_kind` se queda en la BD sin uso.
- **RNF2** — Sin más llamadas a GitHub en el caso normal, y sin alertas nuevas por releases antiguas.
- **RNF3** — `/firmware` no carga más JavaScript.

## Modelo de datos / contratos
- `firmware_compat.kind`: el CHECK de tres valores se sustituye por una FK a `repo_categories (slug)`.
- `firmware_compat.firmware_min` pasa a admitir nulos, con un CHECK que exige al menos uno de los dos límites.
- `firmware_detected`, `firmware_detected_radar`, `firmware_unranged_radar` y `firmware_radar` no cambian (RNF1). Lo nuevo va en la vista `radar_detected` y las funciones `radar_verified(numeric)`, `radar_detected_for(numeric)` y `radar_unranged()`, con el alcance de RF1, la última release (versión y fecha) y un dato que indica si el firmware sale de ella.

## Criterios de aceptación
- **CA1** — pgTAP: un repo seguido de cualquier categoría, también una recién creada, aparece como detectado si tiene rango y como "sin confirmar" si no lo tiene. No aparecen los archivados, los no seguidos, los descartados ni los que ya están en la matriz.
- **CA2** — pgTAP: un rango "hasta 13.60" sale en 12.00 y 13.60, y no en 14.00. La matriz admite cualquier categoría existente y rechaza las que no existen. También admite una entrada sin mínimo, y rechaza una sin ningún límite.
- **CA3** — pytest, con respuestas grabadas: si el rango solo está en la release 15, se guarda esa y ninguna otra de las antiguas. Si está entre las 10 últimas, no se guarda ninguna más. Repetir la ingesta no cambia nada.
- **CA4** — pytest: el texto del README de `BreadJS/elnino` da 14.00–14.42, y todos los casos de extracción actuales dan lo mismo que antes.
- **CA5** — `/firmware/[version]` muestra los repos agrupados por categoría, con "sin verificar". Un repo cuya última release no indica firmware muestra esa release y, aparte, el firmware "según una release anterior" con su enlace (navegador, en el ordenador y en el móvil).
- **CA6** — En el panel no queda "Tipo de radar", y un emulador detectado "hasta 13.60" se puede confirmar con un clic sin indicar el mínimo, descartar y deshacer (navegador).
- **CA7** — Verificación completa en verde y revisión de `ux-design`.
- **CA8** — Producción: migración aplicada, `ingest-github` ejecutado, y todos los repos seguidos y no archivados están en la matriz, en lo detectado, en "sin confirmar" o descartados.

## Preguntas abiertas
Ninguna. D3 y D6 son propuestas del orquestador; el resto lo ha decidido el usuario.
