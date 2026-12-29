# SPEC018 — Lanzamiento público
Estado: draft   ·   Depende de: SPEC007, SPEC014, SPEC015, SPEC017, SPEC022, SPEC027

## Contexto
La web funciona en `prosperocodex-app.vercel.app`, pero no está preparada para anunciarla. Comprobado el 28-12-2026:

1. **Buscador sin límite de uso.** Un bot o un pico de visitas podría saturar la base de datos gratuita. SPEC009 quita Gemini del buscador, así que no habrá cuota de la web que proteger.
2. **Invisible para buscadores y redes.** `/robots.txt` y `/sitemap.xml` dan 404. Tampoco hay imagen para compartir, y todas las páginas llevan la misma descripción.
3. **Sin información sobre el proyecto.** No se explica quién lo mantiene, de dónde salen los datos, qué contenido se excluye ni cómo pedir una corrección o una retirada.
4. **Sin medición.** No se sabe si alguien usa la web ni qué páginas visita.
5. **Cabeceras de seguridad.** Solo se envía `Strict-Transport-Security`, que pone Vercel.
6. **Repositorio público sin licencia.** Sin ella, nadie tiene permiso claro para reutilizar el código.
7. **Panel más expuesto.** Se entra solo con correo y contraseña. Además, con la sesión caducada, enviar un formulario da un error genérico en vez de llevar al acceso.
8. **Nadie enseña a usarla.** Quien llega nuevo no sabe qué significan la vigencia, los rangos de firmware o los estados del radar. Lo resuelve SPEC027.

## Objetivo
Poder anunciar la web sabiendo que aguanta un pico de visitas sin coste, que se encuentra y se comparte bien, y que deja claro qué es y qué no es.

## Decisiones
D1–D8 decididas por el usuario el 28-12-2026, y D9–D11 el 29-12-2026. La spec sigue en borrador, pendiente de su aprobación.

- **D1 — Límite por visitante** (simplificada el 28-12-2026: el tope diario de Gemini sobra con SPEC009).
  Una regla de límite de peticiones en el firewall de Vercel sobre `/buscar` y `/api/search`. El plan gratuito incluye una regla por proyecto, por IP y con ventanas de 10 segundos a 10 minutos. Valor inicial: 30 peticiones por minuto.
- **D2 — Dominio propio: `prosperocodex.com`**, si está libre. Lo compra el usuario. Se compra antes de anunciar, para no cambiar los enlaces después. La dirección actual redirige a la nueva.
- **D3 — Analítica de Vercel**, sin cookies propias. Incluye 50.000 eventos al mes y se pausa al superarlos, sin cobrar. No se registra lo que se busca.
- **D4 — Página "Acerca de"** en `/acerca`, enlazada desde el pie de todas las páginas y no desde el menú. Reúne qué es, de dónde salen los datos, contenido excluido, relación con Sony (ninguna), privacidad y contacto.
- **D5 — La guía de uso va antes**, en SPEC027 (usuario, 29-12-2026).
- **D6 — Segundo factor en el panel** (incluido a petición del usuario, 28-12-2026). Código temporal de una aplicación de autenticación, obligatorio para el admin y comprobado también en la BD, no solo en la web. Si se pierde el móvil, se restablece desde el panel de Supabase. La recuperación de contraseña por correo queda fuera.
- **D7 — Contacto y autoría.** Aparece el alias `eduymy`, también en la licencia, y las correcciones y retiradas se piden por los issues de GitHub. No se publica ningún correo.
- **D8 — Licencia MIT** para el código.
- **D9 — Todo en un lanzamiento.** El segundo factor (D6) entra antes de anunciar la web, no en una spec aparte.
- **D10 — Responsable en la nota de privacidad.** El nombre del usuario aparece solo ahí; en el resto de la web, el alias (D7). Motivo: el art. 13.1.a del RGPD pide "la identidad y los datos de contacto del responsable" cuando se recogen datos personales, y no aclara si basta un alias. El repositorio es público: el nombre no se escribe en las specs ni en los commits. El texto lo revisa el usuario antes de publicarlo.
- **D11 — Gemini se mantiene en la ingesta**, con la cuota gratuita: transcripciones y estimación de firmware. Los visitantes nunca llegan a Gemini. Los [términos](https://ai.google.dev/gemini-api/terms) (23-03-2026) exigen el plan de pago "when making API Clients available to users in the European Economic Area" y no aclaran el caso de un trabajo interno: el usuario acepta esa duda. Si los términos cambian, se revisa.

## Alcance
**Dentro**: los ocho puntos del contexto y el dominio.

**Fuera**: cuentas de usuario, publicidad o donaciones, planes de pago, respuestas generadas con IA, recuperación de contraseña por correo y versión en inglés.

## Requisitos funcionales
- **RF1 — Límite por visitante.** Según D1. Al superarlo se responde 429. Navegar con normalidad no lo alcanza.
- **RF3 — Buscadores.** `robots.txt` (excluye `/admin` y `/api`), `sitemap.xml` con las páginas públicas y las de cada firmware, dirección canónica y descripción propia por página. Los resultados de `/buscar` con consulta no se indexan.
- **RF4 — Compartir.** Imagen con la identidad de SPEC022. La de `/firmware/[version]` muestra su versión.
- **RF5 — Acerca de.** Según D4, con pie común en todas las páginas públicas.
- **RF14 — Datos de YouTube al día.** Los títulos, descripciones y fechas guardados se refrescan al menos cada 30 días, y se retiran los de vídeos borrados o privados. Hoy solo se vuelven a consultar los últimos vídeos de cada canal.
- **RF13 — Licencia.** Fichero `LICENSE` en la raíz, según D8.
- **RF6 — Analítica.** Según D3, solo en las páginas públicas.
- **RF7 — Cabeceras de seguridad.** Política de contenido, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` y prohibición de incrustar la web en otra.
- **RF8 — Errores.** Páginas 404 y de error propias, con enlace al buscador.
- **RF9 — Dominio.** Según D2. Se actualiza donde la dirección esté escrita.
- **RF11 — Segundo factor.** Según D6, con alta guiada la primera vez. Se despliega sin dejar fuera al admin: primero se activa y se prueba, y después se exige.
- **RF12 — Sesión caducada.** Al enviar un formulario del panel sin sesión se va al acceso, con un aviso y vuelta a la misma página.

## Requisitos no funcionales
- **RNF1** — Coste: 0 € más el dominio. El plan gratuito de Vercel es para uso personal y no comercial.
- **RNF2** — El JS de primera carga se mantiene dentro de 177,6 KB, con la analítica incluida.
- **RNF4** — Migración aditiva y despliegue en dos pasos (segundo factor).
- **RNF5** — WCAG 2.2 AA en las páginas nuevas.

## Modelo de datos / contratos
Los permisos de administrador en la BD pasan a exigir el segundo factor (D6). `/api/search` no cambia.

## Criterios de aceptación
- **CA1** — En producción, superar el límite desde una IP da 429, y una sesión normal de búsqueda no (prueba acotada y acordada con el usuario).
- **CA3** — `robots.txt`, `sitemap.xml`, direcciones canónicas y descripciones son correctos en todas las páginas públicas (`next start`).
- **CA4** — Un enlace a la portada y otro a un firmware muestran su imagen al compartirlos (producción).
- **CA5** — `/acerca` se alcanza desde el pie de todas las páginas públicas y contesta a los puntos de D4 (navegador).
- **CA6** — La web y el panel funcionan sin errores de consola con las cabeceras de RF7 (navegador).
- **CA7** — La web no instala cookies a los visitantes, y la analítica recibe visitas (producción).
- **CA8** — El dominio responde con HTTPS y la dirección anterior redirige conservando la ruta (producción).
- **CA11** — Sin el segundo factor no se puede leer ni cambiar nada del panel, ni desde la web ni con peticiones directas a la BD (pgTAP y navegador).
- **CA12** — Con la sesión caducada, enviar un formulario lleva al acceso y no guarda nada (navegador).
- **CA13** — Ningún vídeo guardado lleva más de 30 días sin refrescar (pytest con BD y producción).
- **CA9** — RNF2 medido, revisión de `ux-design`, `/security-review` y verificación completa en verde.

## Preguntas abiertas
- **P4 — Condiciones de la API de YouTube.** Leídas el 29-12-2026 ([políticas](https://developers.google.com/youtube/terms/developer-policies)):
  - Piden enlazar los términos de YouTube y la política de privacidad de Google, y decir que se usan sus servicios. Entra en "Acerca de".
  - Los datos públicos se guardan "not longer than 30 calendar days" y después "must either delete or refresh": RF14.
  - "must require users to agree to a privacy policy before users can access" la aplicación, sin excepción escrita para webs sin cuentas. Falta decidir cómo: una frase visible en el pie o un aviso que haya que aceptar.
  - Falta leer la guía de marca (atribución) y lo que digan de datos derivados, por las transcripciones.
