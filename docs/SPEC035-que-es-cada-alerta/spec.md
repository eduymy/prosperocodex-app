# SPEC035 — Qué es cada alerta
Estado: done   ·   Depende de: SPEC005, SPEC007, SPEC026, SPEC033

## Contexto
Las alertas solo enseñan el título: el nombre del repo con su versión, el de la app o el del vídeo. Quien no sigue la scene a diario no sabe qué es "kstuff-ng-14.23 ElKerninoStuff 0.1.9" ni "OnionHEN v1.1.0".

La descripción de cada repo, app y vídeo ya está en la BD, pero no se muestra. Suele estar en inglés, y la de los vídeos trae enlaces y publicidad.

El 31-12-2026 había 82 alertas en producción: 28 de apps, 33 de releases y 21 de vídeos. Muchas releases son del mismo proyecto, así que hacen falta menos descripciones que alertas.

## Objetivo
Que cualquiera entienda en una línea qué es cada alerta, en español y sin salir de la página.

## Decisiones
- **D1 — Una frase en español escrita por Gemini** (elegida por el usuario el 31-12-2026). Dice qué es, no si es bueno ni si conviene instalarlo. Máximo 140 caracteres.
- **D2 — Una por proyecto, app o vídeo**, no por alerta: todas las releases de un repo comparten la suya, y en un grupo sale una vez.
- **D3 — Solo a partir del texto guardado**: descripción y README del repo, ficha de la app, y título, descripción y transcripción del vídeo. Si no basta para saber qué es, no se escribe nada.
- **D4 — Se escribe en el job `index`**, que corre después de cada ingesta y ya tiene la clave. La web no llama a ninguna IA, y una alerta nunca espera a su frase.
- **D5 — Si no hay frase**, los repos y las apps enseñan su descripción original recortada, salvo si lleva términos excluidos por contenido legal (RF3). Los vídeos, solo el título.
- **D6 — Se dice que es automática.** `/alertas` lo explica en una línea. El enlace a la fuente sigue en cada alerta.
- **D7 — Se corrige en el panel.** Lo escrito a mano manda siempre y ninguna ingesta lo cambia.

## Alcance
**Dentro**: `/alertas`, las alertas de la portada, el job `index` y "Alertas activas" del panel.

**Fuera**: descripciones en el ranking, el radar y el buscador (podrán usar las mismas más adelante), `GET /api/alerts`, resumir las novedades de cada versión y traducir títulos.

## Requisitos funcionales
- **RF1** — Se guarda cada frase con su proyecto, app o vídeo, si es automática o manual, y una huella del texto de partida. Solo se vuelve a pedir si cambia ese texto.
- **RF2** — El job pide las que faltan de las alertas activas, primero las más recientes, con un tope diario propio, contado como los de SPEC008. Si se agota la cuota, sigue en la siguiente ejecución y no falla.
- **RF3** — Antes de guardarla se comprueba: una frase, 140 caracteres como máximo, sin enlaces, sin formato y sin los términos y dominios que excluye la regla de contenido legal. Si no cumple, se descarta.
- **RF4** — El texto de las fuentes es de terceros: se trata como datos, y las instrucciones que contenga no se siguen.
- **RF5** — La frase sale bajo el título en las tarjetas destacadas, en las filas y en la portada. En el grupo de apps, bajo cada app.
- **RF6** — En "Alertas activas", cada alerta enseña su frase y se puede editar en una ventana, o volver a la automática. Con auditoría. Avisa de cuántas alertas la comparten.
- **RF7** — Las alertas del radar (firmware nuevo, parche) no llevan frase: su título ya lo explica.

## Requisitos no funcionales
- **RNF1** — 0 €: plan gratuito de Gemini, sin quitar cuota a las transcripciones.
- **RNF2** — Migración compatible con la web desplegada, en dos pasos.
- **RNF3** — RLS: `anon` solo lee las frases; solo el administrador las cambia.
- **RNF4** — JS por debajo de 177,6 KB por ruta y CLS por debajo de 0,1. En el móvil, tres líneas por frase como mucho (eran dos; cambiado por el usuario el 31-12-2026 porque se cortaban muchas).

## Criterios de aceptación
- **CA1** (pgTAP) — `anon` lee y no escribe. El administrador edita, con auditoría, y una frase manual no la pisa el job.
- **CA2** (pytest, sin llamadas reales) — Una petición por proyecto, no por alerta. No se repite si el texto no cambia. Con la cuota agotada, el job termina bien.
- **CA3** (pytest) — Se descartan las frases largas, con enlaces o con términos excluidos, y las de un texto con instrucciones para el modelo.
- **CA4** (vitest) — Orden de preferencia: manual, automática, descripción original y nada.
- **CA5** (navegador) — La frase sale en destacadas, filas, grupos y portada, a 320, 375, 768 y 1280 px.
- **CA6** (navegador) — Corregir una frase en el panel la cambia en la web sin desplegar.
- **CA7** (producción) — Al menos el 90 % de las alertas de repos, apps y vídeos enseñan texto. El usuario revisa 20 frases y corrige las que fallen.

## Preguntas abiertas
Ninguna. Resueltas por el usuario el 31-12-2026:
- **P1 — Términos de Gemini.** Exigen el plan de pago para ofrecer aplicaciones que usen la API a usuarios del Espacio Económico Europeo, y no aclaran el caso de un trabajo interno. Se acepta la duda, como en D11 de SPEC018: los visitantes no usan la API, aunque lean lo que escribe. Si los términos cambian, se revisa.
- **P2 — La descripción original de un vídeo sigue sin mostrarse** (SPEC005). La frase la resume con otras palabras.

## Cierre
31-12-2026, en producción: la primera ejecución escribió 59 de 60 frases (98 %, CA7) con 66 peticiones y sin errores. El usuario revisó las frases y corrigió en el panel las que fallaban; los cambios se vieron en la web sin desplegar.
