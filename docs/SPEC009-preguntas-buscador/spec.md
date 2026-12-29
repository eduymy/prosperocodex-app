# SPEC009 — Preguntas en el buscador
Estado: in-progress   ·   Depende de: SPEC007, SPEC011, SPEC015, SPEC017, SPEC022

## Contexto
Esta spec iba a ser un chat a dos columnas, con respuesta generada y vídeos relacionados. El 28-12-2026 el usuario decidió sustituirlo por mejoras en el buscador: los vídeos y sus transcripciones ya salen en `/buscar`, el radar ya responde qué funciona en cada firmware, y un texto generado podía sonar seguro partiendo de fuentes de otro firmware y gastaba cuota de Gemini.

Pruebas en producción ese mismo día:

1. **El firmware escrito en la pregunta no se usa.** "how to jailbreak 9.00" busca sin firmware, y entre los cinco primeros resultados hay dos que solo valen para 14.00. Con el filtro puesto a 9.00 desaparecen.
2. **Lo verificado no aparece.** Aun con el filtro, los primeros resultados son vídeos genéricos ("14.42 o inferior"). El radar de 9.00, en cambio, tiene la respuesta directa, con proyectos verificados, y `/buscar` ni lo menciona.
3. **Poca variedad.** `/buscar` ya agrupa las versiones de un proyecto en una tarjeta, pero pide 10 fragmentos. Si casi todos son del mismo proyecto, quedan muy pocas tarjetas: "que necesito para instalar homebrew en 10.01" da 3 con 8 fragmentos.

Se añaden dos arreglos que estaban apuntados fuera de specs (ampliación aprobada por el usuario el 28-12-2026):

4. **Fragmentos desordenados.** Los de un mismo vídeo salen por relevancia (21:30 antes que 12:34).
5. **Sin JavaScript no hay buscador.** El formulario y los resultados están dentro de un bloque que se carga después, así que solo se ve un texto que lo explica.

El mismo día se añadió un cambio de fondo:

6. **La búsqueda no puede seguir usando la cuota gratuita de Gemini.** Los [términos de la API](https://ai.google.dev/gemini-api/terms) piden el servicio de pago para aplicaciones abiertas a usuarios europeos. El usuario descarta activar el pago, por el riesgo de una factura inesperada, y elige un buscador sin IA.
7. **La búsqueda por palabras actual no basta por sí sola.** Exige que todas las palabras estén en el mismo fragmento, no ignora las vacías ("cómo", "para") ni relaciona variantes o idiomas. Hoy solo se usa como apoyo, o en modo degradado.

## Objetivo
Que el buscador funcione bien sin IA ni servicios de pago, y que quien escriba una pregunta normal, con su firmware dentro, vea primero lo verificado para su consola y después fuentes variadas, sin tener que conocer los filtros.

## Decisiones (aprobadas por el usuario el 28-12-2026)

- **D1 — Cuándo se aplica solo.** Los proyectos también tienen versiones con esa forma ("kstuff 1.05"), y hay preguntas sobre PS4. Por eso el firmware se aplica solo si la pregunta tiene una única versión con formato de firmware y además:
  - va detrás de "fw", "firmware" o "versión", o
  - está entre 3.00 y el último firmware conocido y no lleva una "v" delante.

  Si "versión" acompaña al nombre de un programa, es la versión de ese programa y no se aplica: "versión 1.05" es un firmware, pero "kstuff versión 1.05" y "versión de kstuff 1.05" no (usuario, 29-12-2026). Se toma por programa cualquier palabra que no sea común ni general de la scene ("ps5", "jailbreak", "homebrew"…).

  En los demás casos (menor de 3.00, varias versiones o mención de PS4) no se aplica: se ofrece como sugerencia de un clic, salvo si se menciona PS4.
- **D2 — Siempre a la vista y reversible.** Un aviso dice "Buscando para el firmware 9.00, que has escrito en la pregunta", con un enlace para buscar sin él. El firmware elegido en el formulario manda sobre el detectado.
- **D3 — Lo verificado, encima.** Con firmware, sea detectado o elegido, un bloque breve muestra lo que funciona según el radar, con estado, fecha y fuente, y enlaza a `/firmware/[version]`. Solo entra la matriz verificada, no lo detectado sin revisar.
- **D4 — Variedad.** `/buscar` pasa a contar tarjetas y no fragmentos: hasta 10 fuentes distintas. Un vídeo y su transcripción son la misma fuente y van en una sola tarjeta (usuario, 29-12-2026; cambia lo decidido en SPEC008).
- **D5 — Buscador sin IA.** Las búsquedas de los visitantes no llaman a ningún modelo ni servicio externo.
- **D6 — Búsqueda por palabras mejorada**, toda en Postgres:
  - se ignoran las palabras vacías en español y en inglés, y no hace falta que aparezcan todas las demás: cuantas más y más raras, más arriba;
  - vocabulario de equivalencias de la scene en los dos idiomas ("instalar" e "install", "partidas" y "saves"), corto y versionado en el repositorio;
  - las coincidencias en el título o en el nombre del proyecto pesan más;
  - si una palabra no aparece en ninguna fuente, se busca con el nombre más parecido y se avisa de qué se ha buscado, aunque el resto de la pregunta sí dé resultados: "kstuf ps5" busca "kstuff ps5" (ampliado por el usuario, 29-12-2026). Una palabra que sí aparece no se corrige nunca.
- **D7 — Los embeddings se retiran después.** Primero se despliega y se comprueba la búsqueda nueva. Luego `index` deja de calcularlos y se quita la clave de Gemini de Vercel. La columna y los datos se conservan, por si se quiere volver atrás.
- **D8 — Listón de calidad.** Se compara con `referencia-antes.json`, tomada en producción con embeddings. Si en más de tres de las once preguntas las fuentes son claramente peores, se para y se decide con el usuario, sin desplegar.
- **D9 — Nombres separados o juntos** (usuario, 29-12-2026, al probarlo en producción). Un proyecto se encuentra aunque se escriba con otros espacios o guiones: "prospero store" es ProsperoStore, "ps5 upload" es ps5upload y "shadow mount" es ShadowMountPlus. Las palabras seguidas que juntas forman el nombre de un proyecto cuentan como ese nombre.
- **D10 — Repositorios antes que vídeos** (usuario, 29-12-2026). En un vídeo se nombran muchas cosas, y el buscador se usa sobre todo para encontrar repos. En el orden por relevancia:
  - primero, el proyecto que se nombra en la pregunta;
  - después, los demás repositorios que de verdad encajan, y luego los vídeos;
  - si se escribe una pregunta («cómo…», «error…», «what is…»), el proyecto nombrado va primero y el resto se ordena solo por relevancia y antigüedad: en las pruebas, poner los repositorios delante empeoraba esas respuestas. Lo mismo si solo hay palabras generales de la scene («ps5 jailbreak») o si se nombra un proyecto («kstuff», que es kstuff-ng);
  - un repositorio que apenas coincide no pasa por delante de los vídeos, y los repositorios no ocupan todas las tarjetas si hay vídeos que encajan.

  El orden por fecha y los filtros no cambian. Los límites son ajustes de la BD.

## Alcance
**Dentro**: `/buscar`, la interpretación de la consulta, la función de búsqueda de la BD y la retirada de los embeddings de la web y de `index`.

**Fuera**: respuestas o resúmenes generados con IA, conversación, el registro de búsquedas, y el uso de Gemini en `index` para las transcripciones y la estimación de firmware. Si ese uso encaja en los términos se aclara en SPEC018.

## Requisitos funcionales
- **RF1 — Detección.** Según D1, en el servidor, con una función pura. La pregunta se busca tal como se escribió.
- **RF2 — Aviso y marcha atrás.** Según D2. Buscar sin el firmware detectado queda en la URL, de modo que se puede compartir y no se vuelve a aplicar solo. El formulario ya envía `fw` vacío cuando no se rellena, así que ese valor no puede significar "sin firmware".
- **RF3 — Bloque del radar.** Según D3. Hasta cuatro proyectos, y los que se nombran en la pregunta van primero. Sin datos para ese firmware se dice claramente. Si el radar falla, los resultados se muestran igual.
- **RF4 — Variedad.** Según D4. La tarjeta de un vídeo muestra su miniatura y su título y, si los hay, los fragmentos de la transcripción con su minuto. Con el filtro de fuente "vídeo" o "transcripción" solo entra lo de ese tipo. Se conservan la agrupación, el orden y los filtros de SPEC015.
- **RF10 — Autoría de los vídeos** (usuario, 29-12-2026). La tarjeta de un vídeo dice de qué canal es, con enlace al canal en YouTube, igual que en Alertas: hay que dar crédito a quien lo ha hecho. También en el enlace "Solo este canal" y en su filtro activo, que hoy no dicen el nombre. La API añade el nombre del canal en un campo nuevo.
- **RF5 — API.** `/api/search` mantiene sus campos y no aplica firmware por su cuenta: añade uno con el que ha detectado. Sus resultados cambian, porque usa la búsqueda nueva. `degraded` se conserva y pasa a ser siempre `false`.
- **RF6 — Orden dentro del vídeo.** En una tarjeta con varios fragmentos de una transcripción, se ordenan por minuto. El orden entre tarjetas no cambia.
- **RF7 — Sin JavaScript.** El formulario se ve y se puede enviar. Si los resultados no se pueden mostrar sin JavaScript, la página lo dice.
- **RF8 — Búsqueda sin IA.** Según D5 y D6, con el mismo filtro de firmware, los mismos filtros de SPEC015 y la misma penalización por antigüedad. Desaparece el aviso de "búsqueda simplificada".
- **RF9 — Retirada.** Según D7. En el panel desaparecen los ajustes que solo afectaban a los embeddings.

## Requisitos no funcionales
- **RNF1** — Ninguna llamada externa por búsqueda, y respuesta de la BD por debajo de 300 ms con los datos de producción.
- **RNF2** — Sin JS de cliente nuevo. Migraciones aditivas y despliegue en dos pasos: la web desplegada sigue usando la función actual hasta que se cambia.
- **RNF3** — WCAG 2.2 AA y 375 px sin desbordes. En el móvil, el primer resultado asoma sin tener que recorrer un bloque largo.

## Modelo de datos / contratos
Una función de búsqueda nueva, con los mismos filtros y columnas que `search_chunks_filtered`, que no se modifica. Puede necesitar un índice nuevo para el título y otro para los nombres parecidos. La API gana un campo aditivo.

## Criterios de aceptación
- **CA1** — Tests de la detección: "jailbreak 9.00", "fw 2.50", "versión 1.05" y "10.01 homebrew" se aplican; "kstuff 1.05", "kstuff versión 1.05", "kstuff versión 4.10", "kstuff v4.10", "de 9.00 a 10.01" y "PS4 9.00" no (vitest).
- **CA2** — "how to jailbreak 9.00" muestra el aviso, los proyectos verificados para 9.00 y ningún resultado que solo valga para otro firmware, salvo que no haya fuentes para el suyo (navegador).
- **CA3** — "Buscar sin este firmware" devuelve lo mismo que hoy y se mantiene al cambiar de filtro o de orden (navegador).
- **CA4** — Con un firmware elegido en el formulario y otro en la pregunta manda el del formulario (navegador).
- **CA5** — Las once preguntas de `referencia-antes.json`, comparadas antes y después, cumplen D8 y ninguna se queda sin resultados (revisión con el usuario).
- **CA6** — `/api/search` conserva sus campos y sus filtros (vitest y `next start`).
- **CA13** — Un vídeo que coincide por su descripción y por su transcripción sale una vez y cuenta como una fuente (pgTAP, vitest y navegador).
- **CA9** — Los fragmentos de un vídeo salen por minuto, y las tarjetas mantienen su orden (vitest y navegador).
- **CA10** — Con JavaScript desactivado, el formulario de `/buscar` se ve y se envía, y con él activado no hay saltos al cargar (navegador).
- **CA11** — Tests de la función: palabras vacías, pregunta larga, equivalencias en los dos idiomas, nombre con errata (solo y junto a otras palabras), título por delante, filtros, firmware y antigüedad (pgTAP).
- **CA14** — "prospero store", "ps5 upload", "onion hen", "shadow mount" y "kstuff ng" dan primero su repositorio, igual que escritos juntos, y con preguntas generales los repositorios que encajan van antes que los vídeos sin dejarlos fuera (pgTAP y producción).
- **CA15** — Toda tarjeta de vídeo o transcripción muestra el nombre de su canal y enlaza a él; el filtro por canal muestra el nombre y no el identificador (vitest y navegador).
- **CA12** — En producción, sin `GEMINI_API_KEY` en Vercel, el buscador funciona con normalidad, y `index` termina en verde sin calcular embeddings.
- **CA7** — RNF1 y RNF2 comprobados, revisión de `ux-design` y verificación completa en verde.
- **CA8** — Producción y prueba del usuario.

## Preguntas abiertas
Ninguna.
