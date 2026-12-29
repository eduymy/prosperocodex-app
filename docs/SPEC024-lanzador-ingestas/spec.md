# SPEC024 — Ingestas puntuales, lanzadas desde Supabase
Estado: in-progress   ·   Depende de: SPEC002, SPEC005, SPEC014

## Contexto
Las ingestas las lanza el programador de GitHub Actions, que no garantiza la hora: retrasa y se salta ejecuciones. `ingest-alerts` está programada cada hora y, entre el 27 y el 29-12-2026, se ejecutó cada 5–8 h, siempre sin errores. `ingest-github` (cada 6 h) también llega tarde y a horas irregulares.

El 29-12-2026 el usuario preguntó por qué las alertas no se actualizan cada hora y eligió que las lance Supabase, que ya forma parte del proyecto y tiene un programador propio (`pg_cron`) sin coste.

## Objetivo
Que las alertas se revisen cada hora de verdad y la ingesta de GitHub cada 6 h, sin ningún servidor nuevo ni coste, y que se note enseguida si el lanzador deja de funcionar.

## Alcance
**Dentro**: el lanzador en Supabase, los horarios de los dos workflows de ingesta, el aviso en el panel y el texto de las alertas en la web.

**Fuera**
- Ejecutar las ingestas dentro de Supabase: siguen en GitHub Actions, con el mismo código.
- `index`, que ya se ejecuta solo al terminar cada ingesta.
- Servicios externos de programación.

## Decisiones
- **D1 — Lanza Supabase** (usuario, 29-12-2026). `pg_cron` llama a una función que pide a GitHub, con `pg_net`, que ejecute el workflow (`workflow_dispatch`).
- **D2 — Las dos ingestas** (propuesta del orquestador). `ingest-alerts` cada hora, e `ingest-github` a las 00:00, 06:00, 12:00 y 18:00 UTC, con el descubrimiento en la de las 00:00. Es el mismo mecanismo, y una tarea programada más.
- **D3 — GitHub queda de respaldo** (propuesta del orquestador). Los workflows conservan un horario propio, con menos frecuencia: `ingest-alerts` cada 6 h e `ingest-github` una vez al día. Si coinciden las dos vías no pasa nada, porque las ingestas son idempotentes y no se solapan (`concurrency`).
- **D4 — Token mínimo, cifrado y creado por el usuario** (propuesta del orquestador).
  - Token de GitHub de tipo "fine-grained", limitado a este repositorio y con un único permiso: Actions, lectura y escritura.
  - Lo guarda el usuario en Supabase Vault, desde la página de Vault del panel de Supabase y no desde el SQL Editor, que guarda las consultas (ver [`guia-token.md`](guia-token.md)). No pasa por el repo, por la conversación ni por el panel.
  - Se propone una caducidad de un año. El panel avisa si GitHub lo rechaza (D5).
- **D5 — Los fallos se ven en el panel** (propuesta del orquestador). El inicio de `/admin` muestra el último lanzamiento. Si GitHub lo rechazó, o no hay token, un aviso dice qué ha pasado y cómo renovarlo.
- **D6 — Reintentos de las transcripciones separados** (orquestador, 29-12-2026, tras la revisión de código). `index` se ejecuta después de cada ingesta de alertas y cada vídeo tiene 3 intentos. Con una revisión cada hora, un corte de Gemini de 3 h los agotaría y el vídeo se quedaría sin transcripción. Entre dos intentos del mismo vídeo pasan al menos 6 h, salvo que cambie su texto.

## Requisitos funcionales
- **RF1 — Lanzador.** Una función privada recibe el workflow y sus parámetros, lee el token de Vault y envía la petición.
  - Solo acepta los dos workflows de D2.
  - Sin token no hace ninguna petición y lo deja anotado. Es el caso de la BD local y de la CI.
  - Guarda cada lanzamiento (workflow, hora y resultado) en una tabla propia, con limpieza de los de más de 30 días.
- **RF2 — Horarios.** Dos tareas de `pg_cron` según D2, creadas en la migración y que se pueden volver a aplicar sin duplicarse.
- **RF3 — Respaldo.** Horarios de los workflows según D3. El descubrimiento diario no se ejecuta dos veces el mismo día por las dos vías, o es inocuo si ocurre.
- **RF4 — Panel.** Según D5, junto al estado de las ingestas que ya existe (SPEC014).
  - Un fallo suelto se reintenta solo y es una nota. Si no hay ningún lanzamiento aceptado en 2 h (alertas) o 7 h (GitHub), o la tarea no llega a ejecutarse desde que se guardó el token, es un aviso.
- **RF5 — Web.** La línea de las alertas pasa a decir "Las alertas se revisan cada hora", con la última revisión como hoy.
- **RF6 — Guía.** Pasos para crear, guardar y renovar el token en `docs/`, sin valores reales.

## Requisitos no funcionales
- **RNF1 — Seguridad.** Ni `anon` ni `authenticated` pueden ejecutar el lanzador, leer el token ni leer los lanzamientos, salvo el administrador, que ve el estado a través de una función. El token no aparece en registros, tablas propias ni mensajes de error.
  - **Límite conocido** (29-12-2026): mientras una petición espera, `pg_net` guarda su cabecera en `net.http_request_queue`, y Supabase da acceso a esa tabla a todos los roles sin que `postgres` pueda revocarlo. Por la API no se llega, porque el esquema `net` no está expuesto. No debe exponerse nunca.
- **RNF2 — Coste 0 €.** Los minutos de Actions son gratuitos en repositorios públicos. Hay que comprobar que revisar cada hora cabe en las cuotas gratuitas de YouTube y de Gemini (`index` se ejecuta tras cada ingesta y solo procesa lo pendiente).
- **RNF3** — Despliegue en dos pasos: migración y workflows, y después la web. El texto "cada hora" no se publica hasta comprobar que se cumple.

## Criterios de aceptación
- **CA1** — pgTAP: sin token no se envía nada y queda anotado. Con un token de prueba se encola una petición a la URL correcta, sin que el token aparezca en la tabla de lanzamientos. Un workflow no permitido se rechaza.
- **CA2** — pgTAP: permisos de RNF1. Aplicar dos veces la creación de las tareas deja solo dos.
- **CA3** — El inicio del panel distingue lanzamiento correcto, rechazado y sin token (navegador, con datos de prueba).
- **CA4** — Verificación completa en verde.
- **CA5** — Producción: en 24 h, al menos 22 ejecuciones de `ingest-alerts` y 4 de `ingest-github` lanzadas desde Supabase, y ningún hueco de más de 2 h en las alertas.
- **CA6** — Producción: tras CA5, la web dice "cada hora".

## Preguntas abiertas
Ninguna. D2 a D5 son propuestas del orquestador, aprobadas por el usuario el 29-12-2026.
