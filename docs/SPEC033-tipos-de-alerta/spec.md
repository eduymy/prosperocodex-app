# SPEC033 — Tipos de alerta editables
Estado: done   ·   Depende de: SPEC005, SPEC006, SPEC016, SPEC026

## Contexto
Los 8 tipos de alerta están fijados en el código y en un `CHECK` de la BD. Desde el panel se cambian su etiqueta, sus palabras clave y su peso, pero no se pueden crear otros.

De las 88 alertas del 30-12-2026, 41 son "Exploit o HEN". Ahí se mezclan noticias de jailbreak, unas 15 guías en vídeo y unas 21 versiones de kstuff y otros HEN.

El peso decide a la vez dos cosas: qué tipo gana cuando un título coincide con varios y lo arriba que sale la alerta. Casi todas las guías llevan "jailbreak" en el título, así que para clasificarlas bien habría que ponerlas también por encima de las noticias.

En el mismo panel, "Alertas activas" enseña todas las alertas vigentes en una sola lista, una debajo de otra. Ocupa demasiado alto.

## Objetivo
Que cada alerta diga qué es de verdad, que se puedan añadir tipos desde el panel sin tocar código y que la lista de alertas activas se recorra sin tanto desplazamiento.

## Decisiones
- **D1 — Tres tipos nuevos**: "Guías y tutoriales", "HEN y kstuff" y "Emuladores y juegos". "Exploit o HEN" pasa a llamarse "Jailbreak y exploits".
- **D2 — Prioridad e importancia, por separado.** La **prioridad** (1 es la primera) decide qué tipo gana y el orden de los filtros. El **peso** solo decide lo arriba que sale la alerta. Los números van de 1 en 1.
- **D3 — Se crean desde el panel**, con nombre, icono, tono, palabras clave, prioridad y peso. El identificador sale del nombre y no cambia.
- **D4 — Los 8 actuales no se borran**, porque la ingesta los asigna por su cuenta (app nueva, repo archivado, firmware nuevo). Se pueden desactivar. Los demás, incluidos los tres nuevos, sí se borran.
- **D5 — El tono se elige entre los cuatro que ya usa la web** (verde, ámbar, rojo y neutro), y no un color libre: así el contraste está garantizado en claro y en oscuro.
- **D6 — Los tres tipos nuevos nacen desactivados.** La web desplegada no sabe pintarlos. Se activan en el panel cuando la web nueva esté en producción.
- **D7 — Una release de un repo de la categoría `hen` propone "HEN y kstuff"**, si está activo. Si no, "Jailbreak y exploits", como hoy.

- **D8 — "Alertas activas" se agrupa por día y se pliega.** Hoy sale abierto; los demás días, cerrados, con el número de alertas y el de ocultas a la vista. Los días son los de `Europe/Madrid`, como en `/alertas`.
- **D9 — Las noticias van por delante de las guías.** Cada tipo puede tener **frases que mandan**, que se miran antes que las palabras clave de todos los tipos. "Jailbreak y exploits" empieza con "jailbreak released", "jailbreak has arrived", "jailbreak is out", "jailbreak is here" (las dos últimas, también con la versión en medio) y "exploit is public". Así, "PS5 14.42 Jailbreak Released! (Early Setup Guide)" es noticia. "Aviso de riesgo" gana siempre, también a una frase.

### Valores de partida
| Prioridad | Tipo | Peso | Palabras clave nuevas |
|---|---|---|---|
| 1 | Aviso de riesgo | 1,6 | — |
| 2 | Firmware nuevo | 1,5 | — |
| 3 | Parche de Sony | 1,4 | — |
| 4 | **Guías y tutoriales** (`guide`) | 0,9 | guide, how to, tutorial, setup, explained, walkthrough, step by step |
| 5 | **Emuladores y juegos** (`games`) | 1,0 | emulator, emulation, ps5sx3, native port, recomp, decomp |
| 6 | **HEN y kstuff** (`hen`) | 1,1 | hen, kstuff, etahen, nexhen, onionhen, aniketoshen, homebrew enabler |
| 7 | Caída de DNS | 1,3 | — |
| 8 | Jailbreak y exploits | 1,3 | — |
| 9 | App homebrew nueva | 1,0 | — |
| 10 | Nueva versión | 1,0 | — |
| 11 | Vídeo destacado | 0,8 | — |

La migración respeta las etiquetas, las palabras clave y los pesos cambiados en el panel. La etiqueta de "Exploit o HEN" solo cambia si sigue siendo la original.

## Alcance
**Dentro**: `alert_types`, el clasificador, las secciones "Tipos de alerta" y "Alertas activas" de Ajustes → Alertas, y los filtros e insignias de `/alertas`, la portada y `GET /api/alerts`.

**Fuera**:
- los tipos de las apps de los catálogos, que siguen siendo "App homebrew nueva";
- la agrupación y las destacadas de SPEC026;
- fuentes nuevas, avisos por correo o notificaciones, y clasificar con IA.

## Requisitos funcionales
- **RF1** — `alert_types` guarda además `priority`, `icon`, `tone`, `phrases` (D9) y si el tipo es de los 8 fijos. El `CHECK` de los 8 nombres se sustituye por uno de formato.
- **RF2** — Si coincide "Aviso de riesgo", gana. Si no, compiten los tipos con una frase que manda (D9) y, si no hay ninguno, todos los que coinciden. Entre los que compiten gana el de menor `priority`; si empatan, el de mayor peso, y después el identificador.
- **RF3** — En el panel se crean, editan, desactivan y borran tipos en una ventana, con auditoría. Al borrar uno, la confirmación dice cuántas alertas activas tiene. Sus alertas dejan de verse hasta la siguiente ingesta, que las clasifica con el resto de tipos. Las ocultas siguen ocultas.
- **RF4** — El panel explica en una frase cada uno la prioridad, el peso y las frases que mandan. Las frases se editan como las palabras clave, una por línea.
- **RF5** — Los filtros, las insignias y la API leen los tipos de la BD. Un icono o un tono desconocido cae en uno genérico y nunca rompe la página.
- **RF6** — Las direcciones `?tipo=` y `?type=` actuales siguen valiendo. Un tipo que no existe se trata como hoy.
- **RF7** — Los cambios se aplican a las alertas vigentes en la siguiente ingesta, como ahora.
- **RF8** — En "Alertas activas", cada día es un bloque plegable, del más reciente al más antiguo. Si hoy no hay alertas, sale abierto el día más reciente que tenga. Funciona con teclado. El plegado es nativo, pero el panel entero necesita JavaScript para mostrar su contenido (ya era así antes de esta spec). Salen todas las vigentes: hoy la lista se corta en 100 y ya hay 88.
- **RF9** — Ocultar o mostrar una alerta no cierra su día ni mueve la página (SPEC031).

## Requisitos no funcionales
- **RNF1** — Migración compatible con la web desplegada (D6), en dos pasos.
- **RNF2** — JS por debajo de 177,6 KB por ruta.
- **RNF3** — RLS: solo el administrador crea, edita y borra. `anon` solo lee.

## Criterios de aceptación
- **CA1** (pgTAP) — Un administrador crea y borra un tipo propio; no puede borrar ninguno de los 8, y `anon` no puede escribir. Todo queda en la auditoría.
- **CA2** (pytest) — "PS5 Jailbreak 14.42 Guide" es una guía, "kstuff-ng-14.23 0.1.9" es HEN y "PS5 Jailbreak 14.10 Exploit Is Public: Setup, What It Does & Limits" y "PS5 14.42 Jailbreak Released! (Early Setup Guide)" son noticias de jailbreak. "… Kstuff-NG Explained (Should You Update?)" es un aviso de riesgo. Con los tres nuevos desactivados, el resultado es el de hoy.
- **CA3** (pytest) — Cambiar el peso no cambia el tipo de ninguna alerta.
- **CA4** (navegador) — Un tipo creado en el panel aparece con su nombre, icono y tono en el filtro y en las insignias, sin desplegar.
- **CA5** (vitest) — Ninguna lista fija de tipos decide qué se pinta, y un icono desconocido no rompe la página.
- **CA6** (producción) — Con los tres tipos activos, "Jailbreak y exploits" baja de la mitad de lo que tenía y ninguna alerta desaparece por el cambio.
- **CA7** (vitest, navegador) — Con las alertas de una semana, la sección enseña al entrar solo las de un día. Están todas, sin repetirse, y los números de cada día coinciden con su lista.
- **CA8** (navegador) — Tras ocultar una alerta de un día abierto, ese día sigue abierto y la página no se mueve.

## Preguntas abiertas
Ninguna. D1 a D9, aprobadas por el usuario el 30-12-2026.

## Cierre
31-12-2026, en producción: con los tres tipos activos, "Jailbreak y exploits" baja de 36 a 7 alertas y no desaparece ninguna (CA6). Quedan 20 en "HEN y kstuff", 10 en "Guías y tutoriales" y 1 en "Emuladores y juegos". El usuario añadió en el panel las frases "jailbreak promised" y "jailbreak news".
