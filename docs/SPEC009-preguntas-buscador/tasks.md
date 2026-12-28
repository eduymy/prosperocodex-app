# Tasks — SPEC009

Se empieza cuando SPEC022 esté cerrada, porque las dos cambian `/buscar` y la portada. No hay migración: la web se despliega en un solo paso.

- [ ] **T1 — Punto de partida** (orquestador; CA5): diez preguntas de referencia, en inglés y en español, con y sin firmware, y sus resultados en producción antes de cambiar nada. Incluye las de CA1 y CA2. Se guardan en esta carpeta.
- [ ] **T2 — Detección del firmware** (`frontend`; RF1, RF5, D1; CA1, CA6): función pura con sus tests, que distingue entre aplicar, sugerir y no hacer nada. El último firmware conocido sale de la BD. `/api/search` solo añade el campo con lo detectado, sin cambiar sus resultados.
- [ ] **T3 — `/buscar` con el firmware detectado** (`frontend`, después de T2; RF2, D2; CA2–CA4): aviso, sugerencia de un clic y "Buscar sin este firmware" con su propio parámetro en la URL, que se conserva al cambiar de filtro, de orden y al enviar el formulario. Vale también para las búsquedas hechas desde la portada.
- [ ] **T4 — Variedad** (`frontend`, después de T3; RF4, D4, RNF1; CA5, CA6): hasta 10 fuentes distintas en `/buscar`, pidiendo más fragmentos en la misma consulta. Los avisos de antigüedad y de otro firmware se calculan sobre lo que se muestra.
- [ ] **T5 — Bloque del radar** (`frontend`, después de T3; RF3, D3, RNF3; CA2): hasta cuatro proyectos verificados, primero los nombrados en la pregunta, con los casos "sin datos" y "el radar falla". Reutiliza `getRadarData` y los componentes del radar.
- [ ] **T9 — Arreglos de `/buscar`** (`frontend`, después de T4 y T5 y antes de T6; RF6, RF7; CA9, CA10): fragmentos de un vídeo por minuto y formulario utilizable sin JavaScript, sin perder los valores de la URL ni el prerender.
- [ ] **T6 — Pruebas** (`qa`; CA1–CA7, CA9, CA10): criterios en el navegador, las diez preguntas comparadas con T1, regresión de los filtros de SPEC015, JS y registro sin avisos de prerender. Con pocas consultas, porque gastan cuota.
- [ ] **T7 — Revisión de diseño** (`ux-design`; RNF3, CA7): aviso, sugerencia y bloque del radar a 375 y 1280 px, en claro y oscuro, con teclado.
- [ ] **T8 — Verificación, producción y cierre** (orquestador y usuario; CA5, CA7, CA8): verificación completa, `/code-review`, skill `hybrid-rag` al día, commit y push con permiso, CI, Vercel, y revisión de las diez preguntas con el usuario en producción.
