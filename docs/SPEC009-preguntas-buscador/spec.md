# SPEC009 — Preguntas en el buscador
Estado: approved   ·   Depende de: SPEC007, SPEC011, SPEC015, SPEC017, SPEC022

## Contexto
Esta spec iba a ser un chat a dos columnas, con respuesta generada y vídeos relacionados. El 28-12-2026 el usuario decidió sustituirlo por mejoras en el buscador: los vídeos y sus transcripciones ya salen en `/buscar`, el radar ya responde qué funciona en cada firmware, y un texto generado podía sonar seguro partiendo de fuentes de otro firmware y gastaba cuota de Gemini.

Pruebas en producción ese mismo día:

1. **El firmware escrito en la pregunta no se usa.** "how to jailbreak 9.00" busca sin firmware, y entre los cinco primeros resultados hay dos que solo valen para 14.00. Con el filtro puesto a 9.00 desaparecen.
2. **Lo verificado no aparece.** Aun con el filtro, los primeros resultados son vídeos genéricos ("14.42 o inferior"). El radar de 9.00, en cambio, tiene la respuesta directa, con proyectos verificados, y `/buscar` ni lo menciona.
3. **Poca variedad.** `/buscar` ya agrupa las versiones de un proyecto en una tarjeta, pero pide 10 fragmentos. Si casi todos son del mismo proyecto, quedan muy pocas tarjetas: "que necesito para instalar homebrew en 10.01" da 3 con 8 fragmentos.

Se añaden dos arreglos que estaban apuntados fuera de specs (ampliación aprobada por el usuario el 28-12-2026):

4. **Fragmentos desordenados.** Los de un mismo vídeo salen por relevancia (21:30 antes que 12:34).
5. **Sin JavaScript no hay buscador.** El formulario y los resultados están dentro de un bloque que se carga después, así que solo se ve un texto que lo explica.

## Objetivo
Que quien escriba una pregunta normal, con su firmware dentro, vea primero lo verificado para su consola y después fuentes variadas, sin tener que conocer los filtros.

## Decisiones (aprobadas por el usuario el 28-12-2026)
- **D1 — Cuándo se aplica solo.** Los proyectos también tienen versiones con esa forma ("kstuff 1.05"), y hay preguntas sobre PS4. Por eso el firmware se aplica solo si la pregunta tiene una única versión con formato de firmware y además:
  - va detrás de "fw", "firmware" o "versión", o
  - está entre 3.00 y el último firmware conocido y no lleva una "v" delante.

  En los demás casos (menor de 3.00, varias versiones o mención de PS4) no se aplica: se ofrece como sugerencia de un clic, salvo si se menciona PS4.
- **D2 — Siempre a la vista y reversible.** Un aviso dice "Buscando para el firmware 9.00, que has escrito en la pregunta", con un enlace para buscar sin él. El firmware elegido en el formulario manda sobre el detectado.
- **D3 — Lo verificado, encima.** Con firmware, sea detectado o elegido, un bloque breve muestra lo que funciona según el radar, con estado, fecha y fuente, y enlaza a `/firmware/[version]`. Solo entra la matriz verificada, no lo detectado sin revisar.
- **D4 — Variedad.** `/buscar` pasa a contar tarjetas y no fragmentos: hasta 10 fuentes distintas. La relevancia no cambia.

## Alcance
**Dentro**: `/buscar` y la interpretación de la consulta.

**Fuera**: respuestas o resúmenes generados con IA, conversación, cambios en la puntuación o en el índice, y el registro de búsquedas.

## Requisitos funcionales
- **RF1 — Detección.** Según D1, en el servidor, con una función pura. La pregunta se busca tal como se escribió.
- **RF2 — Aviso y marcha atrás.** Según D2. Buscar sin el firmware detectado queda en la URL, de modo que se puede compartir y no se vuelve a aplicar solo. El formulario ya envía `fw` vacío cuando no se rellena, así que ese valor no puede significar "sin firmware".
- **RF3 — Bloque del radar.** Según D3. Hasta cuatro proyectos, y los que se nombran en la pregunta van primero. Sin datos para ese firmware se dice claramente. Si el radar falla, los resultados se muestran igual.
- **RF4 — Variedad.** Según D4. Se conservan la agrupación, el orden y los filtros de SPEC015.
- **RF5 — API.** `/api/search` no cambia sus resultados ni aplica firmware por su cuenta: solo añade un campo con el que ha detectado.
- **RF6 — Orden dentro del vídeo.** En una tarjeta con varios fragmentos de una transcripción, se ordenan por minuto. El orden entre tarjetas no cambia.
- **RF7 — Sin JavaScript.** El formulario se ve y se puede enviar. Si los resultados no se pueden mostrar sin JavaScript, la página lo dice.

## Requisitos no funcionales
- **RNF1** — Ni una llamada más a Gemini por búsqueda.
- **RNF2** — Sin JS de cliente nuevo ni migraciones.
- **RNF3** — WCAG 2.2 AA y 375 px sin desbordes. En el móvil, el primer resultado asoma sin tener que recorrer un bloque largo.

## Modelo de datos / contratos
Sin cambios en la BD: `search_chunks_filtered` ya admite pedir más fragmentos. La API gana un campo aditivo.

## Criterios de aceptación
- **CA1** — Tests de la detección: "jailbreak 9.00", "fw 2.50" y "10.01 homebrew" se aplican; "kstuff 1.05", "kstuff v4.10", "de 9.00 a 10.01" y "PS4 9.00" no (vitest).
- **CA2** — "how to jailbreak 9.00" muestra el aviso, los proyectos verificados para 9.00 y ningún resultado que solo valga para otro firmware, salvo que no haya fuentes para el suyo (navegador).
- **CA3** — "Buscar sin este firmware" devuelve lo mismo que hoy y se mantiene al cambiar de filtro o de orden (navegador).
- **CA4** — Con un firmware elegido en el formulario y otro en la pregunta manda el del formulario (navegador).
- **CA5** — Diez preguntas de referencia, en inglés y en español, comparadas antes y después: ninguna pierde un resultado útil y ninguna muestra menos fuentes distintas (navegador, revisión con el usuario).
- **CA6** — `/api/search` devuelve los mismos resultados que antes para las mismas peticiones (vitest y `next start`).
- **CA9** — Los fragmentos de un vídeo salen por minuto, y las tarjetas mantienen su orden (vitest y navegador).
- **CA10** — Con JavaScript desactivado, el formulario de `/buscar` se ve y se envía, y con él activado no hay saltos al cargar (navegador).
- **CA7** — RNF1 y RNF2 comprobados, revisión de `ux-design` y verificación completa en verde.
- **CA8** — Producción y prueba del usuario.

## Preguntas abiertas
Ninguna.
