# Tasks — SPEC009

Se empieza cuando SPEC022 esté cerrada. La migración va antes que la web, en su propio commit.

- [x] **T1 — Punto de partida** (orquestador; CA5): once preguntas en `referencia-antes.json`, dos de ellas también con filtro de firmware, tomadas de producción el 28-12-2026.
- [x] **T2 — Función de búsqueda** (`backend`; RF8, D6, RNF1, RNF2; CA11): migración con la función nueva y sus índices, vocabulario de equivalencias y tests pgTAP. Mide el tiempo con un volumen de datos como el de producción.
- [x] **T3 — Prueba de calidad** (orquestador; D8, CA5): tras aplicar la migración en producción, comparar las once preguntas llamando a la función nueva, antes de tocar la web. Si no llega al listón, se para y se consulta.
- [x] **T4 — Detección del firmware** (`frontend`; RF1, RF5, D1; CA1, CA6): función pura con sus tests, que distingue entre aplicar, sugerir y no hacer nada. El último firmware conocido sale de la BD.
- [x] **T3b — Vídeo y transcripción, una fuente** (`backend`; D4, RF4; CA13): migración que cambia el recuento de fuentes de `search_sources`, con sus tests. La web publicada no la usa todavía.
- [x] **T5 — `/buscar` y API con la búsqueda nueva** (`frontend`, después de T3; RF5, RF8, D5; CA6): cargador sin Gemini y sin el aviso de búsqueda simplificada.
- [x] **T6 — Firmware detectado en `/buscar`** (`frontend`, después de T4 y T5; RF2, D2; CA2–CA4): aviso, sugerencia de un clic y "Buscar sin este firmware" con su propio parámetro, que se conserva al cambiar de filtro, de orden y al enviar el formulario. Vale también desde la portada.
- [x] **T7 — Variedad y arreglos** (`frontend`, después de T3b y T6; RF4, RF6, RF7, D4; CA9, CA10, CA13): hasta 10 fuentes distintas, vídeo y transcripción en una tarjeta, fragmentos de un vídeo por minuto y formulario utilizable sin JavaScript.
- [x] **T8 — Bloque del radar** (`frontend`, después de T6; RF3, D3, RNF3; CA2): hasta cuatro proyectos verificados, primero los nombrados en la pregunta, con los casos "sin datos" y "el radar falla".
- [x] **T9 — Pruebas** (`qa`; CA1–CA7, CA9, CA10): criterios en el navegador, regresión de los filtros de SPEC015, JS y registro sin avisos.
- [x] **T10 — Revisión de diseño** (`ux-design`; RNF3, CA7): aviso, sugerencia y bloque del radar a 375 y 1280 px, en claro y oscuro, con teclado.
- [x] **T10b — Fragmentos limpios** (`frontend`; salió en T10): sin HTML ni Markdown en crudo, y sin resaltar palabras vacías ni trozos de palabra.
- [x] **T11 — Web en producción** (orquestador y usuario; CA5, CA7, CA8): verificación completa, `/code-review`, commit y push con permiso, y revisión de las once preguntas con el usuario.
- [x] **T11b — Repositorios primero** (`backend`; salió de la prueba del usuario; D9, D10, CA14, RNF1): nombres separados o juntos y repositorios antes que vídeos, en una migración nueva compatible con la web publicada.
- [x] **T11c — Completar la página** (`backend`; salió al comprobar T11b en producción; D9, RNF1): si un nombre unido deja pocas tarjetas ("relapse exploit" daba una), el resto se completa con las palabras sueltas, por debajo.
- [x] **T11d — Canal de cada vídeo** (`frontend`, cuando termine T2b de SPEC025, que toca la misma tarjeta; RF10; CA15): nombre y enlace del canal en la tarjeta, en "Solo este canal", en el filtro activo y en la API.
- [x] **T11e — Primera búsqueda tras un rato sin uso** (orquestador; RNF1): la base de datos gratuita se enfría y la primera consulta roza el corte de 3 s. La web la repite una vez y registra el error, sin la pregunta.
- [x] **T12 — Retirada de los embeddings** (`backend` y `frontend`, después de T11; RF9, D7; CA12): `index` deja de calcularlos, fuera los ajustes sobrantes del panel y skill `hybrid-rag` al día. El usuario borra `GEMINI_API_KEY` de Vercel. Cierre de la spec.
