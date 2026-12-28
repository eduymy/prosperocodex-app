# SPEC018 — Lanzamiento público
Estado: draft   ·   Depende de: SPEC007, SPEC014, SPEC015, SPEC017, SPEC022

## Contexto
La web funciona en `prosperocodex-app.vercel.app`, pero no está preparada para anunciarla. Comprobado el 28-12-2026:

1. **Cuota de Gemini sin proteger.** Cada búsqueda nueva gasta un embedding, tanto desde `/api/search` como desde la página `/buscar`. El job `index` usa la misma API, así que un pico de visitas o un bot podría dejar sin cuota a los dos. Las búsquedas repetidas salen de la caché, y sin cuota ya existe el modo degradado, solo por texto.
2. **Invisible para buscadores y redes.** `/robots.txt` y `/sitemap.xml` dan 404. Tampoco hay imagen para compartir, y todas las páginas llevan la misma descripción.
3. **Sin información sobre el proyecto.** No se explica quién lo mantiene, de dónde salen los datos, qué contenido se excluye ni cómo pedir una corrección o una retirada.
4. **Sin medición.** No se sabe si alguien usa la web ni qué páginas visita.
5. **Cabeceras de seguridad.** Solo se envía `Strict-Transport-Security`, que pone Vercel.
6. **Repositorio público sin licencia.** Sin ella, nadie tiene permiso claro para reutilizar el código.
7. **Panel más expuesto.** Se entra solo con correo y contraseña. Además, con la sesión caducada, enviar un formulario da un error genérico en vez de llevar al acceso.
8. **Nadie enseña a usarla.** Quien llega nuevo no sabe qué significan la vigencia, los rangos de firmware o los estados del radar.

## Objetivo
Poder anunciar la web sabiendo que aguanta un pico de visitas sin coste, que se encuentra y se comparte bien, y que deja claro qué es y qué no es.

## Decisiones propuestas (pendientes de aprobación)
- **D1 — Protección en dos capas.**
  - *Por visitante*: una regla de límite de peticiones en el firewall de Vercel sobre `/buscar` y `/api/search`. El plan gratuito incluye una regla por proyecto, por IP y con ventanas de 10 segundos a 10 minutos. Propuesta inicial: 30 peticiones por minuto.
  - *En total*: un tope diario de embeddings para la web, guardado en la BD y editable en Ajustes. Al alcanzarlo, la búsqueda sigue en modo solo texto y lo avisa. Así `index` siempre conserva su parte.
- **D2 — Dominio propio.** Se compra antes de anunciar, para no cambiar los enlaces después. La dirección actual redirige a la nueva.
- **D3 — Analítica de Vercel**, sin cookies propias. Incluye 50.000 eventos al mes y se pausa al superarlos, sin cobrar. No se registra lo que se busca.
- **D4 — Página "Acerca de"** en `/acerca`, enlazada desde el pie de todas las páginas y no desde el menú. Reúne qué es, de dónde salen los datos, contenido excluido, relación con Sony (ninguna), privacidad y contacto.
- **D5 — Guía de uso** (incluida a petición del usuario, 28-12-2026). Una página corta en `/guia`: buscar con tu firmware, leer la fecha y la vigencia, y usar el radar, las alertas y el ranking. Se enlaza desde el pie y desde "Qué ofrece" en la portada.
- **D6 — Segundo factor en el panel** (incluido a petición del usuario, 28-12-2026). Código temporal de una aplicación de autenticación, obligatorio para el admin y comprobado también en la BD, no solo en la web. Si se pierde el móvil, se restablece desde el panel de Supabase. La recuperación de contraseña por correo queda fuera.

## Alcance
**Dentro**: los ocho puntos del contexto y el dominio.

**Fuera**: cuentas de usuario, publicidad o donaciones, planes de pago, respuestas generadas con IA, recuperación de contraseña por correo y versión en inglés.

## Requisitos funcionales
- **RF1 — Límite por visitante.** Según D1. Al superarlo se responde 429. Navegar con normalidad no lo alcanza.
- **RF2 — Tope diario.** Según D1. Solo cuentan las búsquedas que llaman a Gemini. El contador se reinicia con la cuota de Google, a medianoche del Pacífico, y el gasto del día se ve en el panel.
- **RF3 — Buscadores.** `robots.txt` (excluye `/admin` y `/api`), `sitemap.xml` con las páginas públicas y las de cada firmware, dirección canónica y descripción propia por página. Los resultados de `/buscar` con consulta no se indexan.
- **RF4 — Compartir.** Imagen con la identidad de SPEC022. La de `/firmware/[version]` muestra su versión.
- **RF5 — Acerca de.** Según D4, con pie común en todas las páginas públicas.
- **RF6 — Analítica.** Según D3, solo en las páginas públicas.
- **RF7 — Cabeceras de seguridad.** Política de contenido, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` y prohibición de incrustar la web en otra.
- **RF8 — Errores.** Páginas 404 y de error propias, con enlace al buscador.
- **RF9 — Dominio.** Según D2. Se actualiza donde la dirección esté escrita.
- **RF10 — Guía.** Según D5, con ejemplos reales y sin JS propio.
- **RF11 — Segundo factor.** Según D6, con alta guiada la primera vez. Se despliega sin dejar fuera al admin: primero se activa y se prueba, y después se exige.
- **RF12 — Sesión caducada.** Al enviar un formulario del panel sin sesión se va al acceso, con un aviso y vuelta a la misma página.

## Requisitos no funcionales
- **RNF1** — Coste: 0 € más el dominio. El plan gratuito de Vercel es para uso personal y no comercial.
- **RNF2** — El JS de primera carga se mantiene dentro de 177,6 KB, con la analítica incluida.
- **RNF3** — Si falla el contador del tope diario, la búsqueda sigue funcionando en modo solo texto.
- **RNF4** — Migración aditiva y despliegue en dos pasos. El público solo puede sumar al contador a través de una función acotada.
- **RNF5** — WCAG 2.2 AA en las páginas nuevas.

## Modelo de datos / contratos
Un contador diario de embeddings de la web y su tope, en los ajustes de búsqueda. `/api/search` mantiene su contrato: el modo solo texto ya se indica con `degraded`.

## Criterios de aceptación
- **CA1** — En producción, superar el límite desde una IP da 429, y una sesión normal de búsqueda no (prueba acotada y acordada con el usuario).
- **CA2** — Con el tope diario alcanzado no se llama a Gemini, la búsqueda responde por texto con su aviso y el panel muestra el gasto (pgTAP, vitest y navegador).
- **CA3** — `robots.txt`, `sitemap.xml`, direcciones canónicas y descripciones son correctos en todas las páginas públicas (`next start`).
- **CA4** — Un enlace a la portada y otro a un firmware muestran su imagen al compartirlos (producción).
- **CA5** — `/acerca` se alcanza desde el pie de todas las páginas públicas y contesta a los puntos de D4 (navegador).
- **CA6** — La web y el panel funcionan sin errores de consola con las cabeceras de RF7 (navegador).
- **CA7** — La web no instala cookies a los visitantes, y la analítica recibe visitas (producción).
- **CA8** — El dominio responde con HTTPS y la dirección anterior redirige conservando la ruta (producción).
- **CA10** — La guía se alcanza desde el pie y la portada, y sus ejemplos funcionan (navegador).
- **CA11** — Sin el segundo factor no se puede leer ni cambiar nada del panel, ni desde la web ni con peticiones directas a la BD (pgTAP y navegador).
- **CA12** — Con la sesión caducada, enviar un formulario lleva al acceso y no guarda nada (navegador).
- **CA9** — RNF2 medido, revisión de `ux-design`, `/security-review` y verificación completa en verde.

## Preguntas abiertas
- **P1 — Dominio.** Qué nombre y quién lo compra.
- **P2 — Contacto y autoría.** Qué nombre o alias aparece en "Acerca de" y por qué vía se piden correcciones: un correo dedicado o los issues de GitHub.
- **P3 — Licencia del código.** Cuál, o ninguna.
- **P4 — Tope diario.** El valor inicial sale de la cuota real del proyecto, que se consulta en Google AI Studio, menos lo que gasta `index` (unos 10–20 embeddings en un día normal).
- **P5 — Aviso legal.** Confirmar qué obligaciones tiene una web personal sin ingresos antes de redactar el texto definitivo.
