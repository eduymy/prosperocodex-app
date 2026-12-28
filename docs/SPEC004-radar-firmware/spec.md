# SPEC004 — Radar de firmware
Estado: done   ·   Depende de: SPEC001, SPEC002, SPEC003

## Contexto
La pregunta más habitual de la scene es: **"tengo el firmware X, ¿qué puedo usar hoy?"**. Para responderla hace falta cruzar varios datos:
- qué exploits existen;
- qué HEN o payloads cargan sobre ellos;
- en qué rangos de firmware funciona cada uno;
- cuándo se verificó por última vez.

SPEC001 ya define los rangos (`firmware_min`/`firmware_max`, donde `max = NULL` significa "en adelante") y la función `is_valid_for_firmware`. SPEC002 ingiere releases y README con rangos heurísticos, pero esos rangos no son fiables: dependen de cómo redacte cada autor sus notas.

Esta spec crea el **Radar de firmware**: una matriz de compatibilidad **verificada por una persona**, con fuente y fecha, y un selector de versión en el dashboard que la consulta. Las señales automáticas de SPEC002 solo se muestran como pistas para revisar, nunca como datos confirmados.

## Objetivo
- Responder en un clic qué exploit, HEN y payloads funcionan en un firmware concreto, según la última tabla verificada.
- Cada respuesta lleva su fuente y su fecha, y avisa cuando el dato está desfasado.

## Alcance

**Dentro**
- Matriz curada en `workers/config/firmware_matrix.yaml`, con validación y un job `firmware-sync` que la vuelca a la BD.
- Firmware más reciente de Sony, también curado y con fuente.
- Tablas `firmware_compat` y `firmware_info`, función `firmware_radar(fw)` y vista `firmware_signals`.
- Bloque "Radar de firmware" en `/`, página `/firmware/[version]` y ruta `GET /api/firmware`.

**Fuera**
- Extracción de rangos con LLM: SPEC007.
- Alertas de nuevos exploits o parches: SPEC005.
- Editar la matriz desde la UI. Solo se edita por PR.
- Histórico de cambios de la matriz: ya queda en git.
- Guías de instalación paso a paso.

## Requisitos funcionales

**RF1 — Matriz curada (`firmware_matrix.yaml`).** Es la fuente de verdad. Cambia por PR, igual que `github_repos.yaml`, para que todo cambio quede revisado y con historia. Estructura:
```yaml
settings:
  stale_after_days: 30          # D2
latest_firmware:                # último firmware publicado por Sony
  version: "xx.xx"
  source_url: https://…         # nota oficial o fuente reconocida, nunca una descarga
  verified_at: 2026-12-16
entries:
  - id: relapse-exploit         # estable, único, kebab-case
    name: Relapse Exploit
    kind: exploit               # exploit | hen | payload
    repo: ntfargo/Relapse-Exploit   # opcional; si está, debe estar en github_repos.yaml
    firmware_min: "7.00"
    firmware_max: "13.60"       # vacío = "en adelante"
    state: works                # works | partial | patched
    source_url: https://github.com/ntfargo/Relapse-Exploit
    verified_at: 2026-12-16
    notes: Puede requerir varios intentos en el navegador.
```
- `kind`:
  - `exploit`: da acceso al kernel;
  - `hen`: entorno homebrew residente;
  - `payload`: ELF que se carga sobre un exploit (por ejemplo, kstuff-ng).
- `state`:
  - `works`: funciona en todo el rango;
  - `partial`: funciona con limitaciones, que se explican en `notes`;
  - `patched`: Sony lo ha parcheado. Se mantiene para que se vea por qué ya no aparece.

**RF2 — Validación.** `firmware-sync --check` valida el YAML sin tocar la BD. Se ejecuta en la CI y antes de cada sync. Falla, con un mensaje que indica la entrada culpable, si:
- falta algún campo obligatorio;
- los `id` están repetidos o no son kebab-case;
- `kind` o `state` tienen un valor desconocido;
- una versión no es válida según `firmware.py`, o `firmware_min > firmware_max`;
- un rango supera `latest_firmware`;
- `verified_at` está en el futuro;
- `source_url` no es `https`, o su dominio está en la **lista de dominios prohibidos** (regla legal 5: sitios de descarga de firmwares, PKGs o juegos);
- `repo` no está en `github_repos.yaml`.

**RF3 — Sync (`firmware-sync`).** Upsert idempotente por `id` en `firmware_compat` y por fila única en `firmware_info`. Las entradas que desaparecen del YAML se borran. Registra la ejecución en `ingestion_runs` con `tracked_run`. Se ejecuta:
- después de cada CI en verde de un push a `main`, que es cuando cambia el YAML. Así nunca se ejecuta antes de que el job `migrate` aplique una migración nueva. El sync no cambia nada si el YAML no cambia, por lo que ejecutarlo más veces no tiene coste;
- en un cron diario, como red de seguridad;
- a mano (`workflow_dispatch`).

**RF4 — Consulta `firmware_radar(fw numeric)`.** Función SQL de lectura pública que devuelve las entradas con `is_valid_for_firmware(fw, min, max)`, más dos columnas calculadas:
- `stale = verified_at < current_date − stale_after_days`;
- `kind_order`, para agrupar en este orden: exploit, HEN, payload.

Las entradas `patched` se devuelven con su estado y la UI las muestra aparte. Si `fw > latest_firmware`, la función devuelve 0 filas y la web lo explica (RF6).

**RF5 — Señales sin verificar (`firmware_signals`).** Vista que cruza los documentos de SPEC002 (`source_kind = 'github'`, releases de repos seguidos con rango de firmware) con la entrada de la matriz del mismo `repo`. Una release es señal si se publicó después del `verified_at` de esa entrada **y** su rango declarado es distinto del de la matriz (por ejemplo, amplía `firmware_max`). Columnas:
- `entry_id`, `repo`;
- `title`, `source_url`, `published_at`;
- `firmware_min` y `firmware_max` declarados.

Sirven para saber qué re-verificar. **Nunca se mezclan con los datos verificados** (D3).

**RF6 — Web.**
- **Bloque "Radar de firmware" en `/`:**
  - formulario GET con un campo de versión (`?fw=13.60`, funciona sin JS);
  - chips con versiones habituales: los extremos de los rangos de la matriz;
  - resultado compacto: por tipo, las herramientas que funcionan y un enlace "Ver detalle" a `/firmware/13.60`.
- **Página `/firmware/[version]`** (D4, enlazable y compartible):
  - tarjetas agrupadas por tipo, cada una con nombre (enlace al repo o a la fuente), estado, rango, notas, "verificado hace X días" y enlace a la fuente;
  - un aviso **"Dato con más de 30 días: puede estar desfasado"** cuando `stale`;
  - sección "Parcheado" para las entradas `patched` que cubrían esa versión;
  - sección **"Pendiente de revisar"** con las señales de RF5 de las herramientas que aparecen, separadas visualmente y con la advertencia "detectado automáticamente, sin verificar".
- **Casos especiales:**
  - una versión mayor que `latest_firmware` muestra "Ese firmware aún no existe o no está verificado (el último publicado es xx.xx)";
  - una versión sin resultados muestra "Ninguna herramienta verificada funciona en xx.xx a fecha de hoy";
  - una versión con formato inválido en la página da 404, y en el bloque, un mensaje en el formulario.
- La versión se normaliza con `lib/firmware.ts` (`13.6` → `13.60`), y la URL canónica es `/firmware/13.60`.

**RF7 — `GET /api/firmware?fw=`.** Devuelve `{ fw, latestFirmware, staleAfterDays, items, patched, signals }`. Una versión inválida devuelve 400. Comparte la función de datos con las páginas, con `"use cache"` + `cacheLife("hours")` y la versión como argumento (clave de caché).

## Requisitos no funcionales
- **Coste 0**: sin servicios nuevos. El sync tarda segundos en Actions.
- **Legal**:
  - solo exploits, HEN y homebrew públicos;
  - la lista de dominios prohibidos vive en el código del validador, con tests;
  - la UI nunca enlaza a firmwares, PKGs ni juegos.
- **Vigencia**: no se muestra ningún dato sin `source_url` y `verified_at` (regla de dominio 1). El aviso de antigüedad cumple la regla 2.
- **Accesibilidad y responsive**: mismo criterio que SPEC003 (enlaces navegables con teclado, contraste AA, tarjetas en móvil). El estado nunca se indica solo con color.
- **Seguridad**: lectura con la clave `anon`, RLS y grants según el patrón de SPEC002.

## Modelo de datos / contratos
- **Migración `supabase/migrations/20261218000100_firmware_radar.sql`:**
  - `firmware_compat`: `id text pk`, `name`, `kind`, `repo_full_name`, `firmware_min`, `firmware_max` numeric(5,2), `state`, `source_url`, `verified_at date`, `notes`, `updated_at`;
  - CHECK de `kind`, de `state` y de `min ≤ max`;
  - `firmware_info`: una sola fila con `latest_firmware`, `latest_source_url`, `latest_verified_at`, `stale_after_days`;
  - función `firmware_radar(numeric)`, `stable`, con `security invoker`;
  - vista `firmware_signals` (`security_invoker`);
  - grants y policies de lectura para `anon`.
- **Workers:**
  - `workers/config/firmware_matrix.yaml`;
  - `src/workers/firmware_matrix/` (config, validación, sync);
  - job `firmware-sync` en `cli.py`;
  - workflow `.github/workflows/firmware-sync.yml`;
  - paso `--check` en `ci.yml`.
- **Web:**
  - `src/lib/radar.ts`: funciones puras y tipos;
  - `src/lib/get-radar.ts`: lectura con caché;
  - `src/components/radar/`;
  - `src/app/firmware/[version]/page.tsx`;
  - `src/app/api/firmware/route.ts`;
  - bloque en `src/app/page.tsx`.

### Ejemplo inicial de la matriz
Rangos tomados de lo que declaran los propios repos el 16-12-2026. Antes de entrar en el YAML se vuelven a verificar contra la fuente:
- **Relapse Exploit** (`exploit`): 7.00–13.60, según su README. El repo está archivado, pero el exploit sigue siendo válido en ese rango.
- **kstuff-ng** (`payload`): 1.00–13.60, según las notas de las releases v1.04/v1.05. La nota indica que en 1.05–1.13 retail el gestor de FPKG está desactivado, así que `state: partial` en esos firmwares requeriría una entrada aparte.
- **onionHEN** (`hen`): su README no declara ningún rango, así que **no entra** hasta tener una fuente que lo diga.
- **`latest_firmware`**: se rellena en la implementación con la nota oficial de Sony, que se cita.

Con esa matriz, `/firmware/13.60` mostraría Relapse en "Exploits" y kstuff-ng en "Payloads". `/firmware/6.50` mostraría solo kstuff-ng, con la advertencia de que hace falta un exploit, porque ningún exploit verificado cubre esa versión.

## Criterios de aceptación
- **CA1** `firmware-sync --check` acepta el YAML del repo y rechaza, con un mensaje que nombra la entrada: un `id` duplicado, un `kind` o `state` desconocido, una versión inválida, `min > max`, un rango por encima de `latest_firmware`, `verified_at` en el futuro, `source_url` sin https o de un dominio prohibido y un `repo` que no está seguido (tests con fixtures).
- **CA2** El sync es idempotente: dos ejecuciones seguidas dejan la BD igual. Una entrada quitada del YAML desaparece de `firmware_compat`. La ejecución queda en `ingestion_runs`.
- **CA3** `firmware_radar` (pgTAP) devuelve lo esperado con rangos cerrados, abiertos (`max NULL`) y en los límites exactos. No devuelve nada si `fw > latest_firmware`.
- **CA4** `stale` es true cuando `verified_at` tiene más de `stale_after_days` días, y false en caso contrario.
- **CA5** `firmware_signals` incluye una release posterior a la verificación con un rango distinto, y excluye las anteriores a la verificación o con el mismo rango.
- **CA6** `anon` puede leer `firmware_compat`, `firmware_info`, `firmware_radar` y `firmware_signals`, pero no puede escribir.
- **CA7** Tests de vitest: normalización de la versión y URL canónica, agrupación por tipo, aviso de antigüedad y textos de los casos especiales.
- **CA8** En local, con la matriz de ejemplo:
  - el bloque de `/` responde a `?fw=13.60`;
  - `/firmware/13.6` redirige a `/firmware/13.60`;
  - una versión inválida da 404;
  - las señales aparecen separadas;
  - `/api/firmware?fw=abc` devuelve 400.
- **CA9** La CI ejecuta `--check` sobre el YAML. El workflow `firmware-sync` se lanza después de la CI en verde de cada push a `main`.
- **CA10** Tras desplegar (con la migración aplicada por el job `migrate`, en dos pasos), el radar de Vercel muestra la matriz real.

## Decisiones
- **D1 — Fuente de verdad: YAML en el repo.** Revisado por PR como `github_repos.yaml`. El job `firmware-sync` lo vuelca a `firmware_compat`. No se usan migraciones para los datos, porque cambian a menudo.
- **D2 — Antigüedad: 30 días.** Pasado ese tiempo desde `verified_at`, la UI avisa de que el dato puede estar desfasado. El valor va en `settings.stale_after_days`.
- **D3 — Señales sin verificar: se muestran aparte.** Aparecen como "Pendiente de revisar", con su advertencia, y nunca cuentan como compatibilidad confirmada.
  > SPEC017 añade otro origen sin verificar: lo **detectado automáticamente** desde las releases (o el README) de los repos seguidos que aún no están en la matriz, y los repos **sin rango**. Siguen la misma regla: se muestran aparte y nunca cuentan como compatibles.
- **D4 — Selector en el dashboard y página propia.** Bloque compacto en `/` (`?fw=`) y página enlazable `/firmware/13.60` con el detalle.

- **D5 — Códigos HTTP reales con `proxy.ts`** (decidido durante T12). En producción, `/firmware/[version]` se sirve desde un shell prerenderizado, así que el 404 y la redirección que decide la página llegaban con un 200. `src/proxy.ts` decide antes de renderizar: 308 a la versión canónica y 404 para versiones inválidas.

## Preguntas abiertas
- Ninguna por ahora. La lista inicial de dominios prohibidos y la nota oficial de `latest_firmware` se fijan y se revisan en la implementación.
