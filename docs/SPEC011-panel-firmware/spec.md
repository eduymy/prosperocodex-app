# SPEC011 — Panel de la matriz de firmware
Estado: done   ·   Depende de: SPEC004, SPEC006

> **Actualizado por SPEC020** (28-12-2026): las señales y las entradas desfasadas se revisan en sus colas (`/admin/revisar/*`), y el último firmware se edita en `/admin/ajustes/firmware`. En `/admin/firmware` quedan la matriz y los descartes.

## Contexto
El radar de firmware (SPEC004) se alimenta de una matriz **verificada por una persona**:

- `workers/config/firmware_matrix.yaml` contiene las entradas, `latest_firmware` y `stale_after_days`;
- se cambia por PR y el job `firmware-sync` la vuelca a `firmware_compat` y `firmware_info`;
- la vista `firmware_signals` muestra como "Pendiente de revisar" las releases posteriores a la verificación que declaran otro rango de firmware.

**Ejemplo de señal.** La matriz dice "kstuff-ng funciona de 1.00 a 13.60, verificado el 16-12-2026, con la release v1.05 como fuente". Si el 20-12 sale la v1.06 con el texto "Añadido soporte para 14.00", `github-sync` lee del texto un rango de 1.00 a 14.00. La release es posterior a la verificación y declara otro rango, así que la vista genera una señal. Es solo una pista: la lectura automática se equivoca a menudo (por ejemplo, "corregido un cuelgue en 13.00" puede leerse como soporte de 13.00), y por eso la web la muestra aparte, como "sin verificar". Hoy no hay forma de quitar un falso positivo sin editar el YAML.

SPEC006 llevó a la BD el resto de la configuración y montó el panel `/admin` con Supabase Auth, RLS y auditoría. La matriz es lo único que sigue en YAML. Además, para atender una señal hay que editar el fichero y hacer un PR, aunque la señal sea un falso positivo.

## Objetivo
Mantener la matriz desde el panel con el mismo rigor que hoy, sin PR. Cada dato sigue llevando fuente y fecha de verificación, y cada cambio queda auditado. Las señales se atienden con dos acciones: aplicarlas tras revisar la fuente o descartarlas con motivo.

## Alcance
**Dentro**
- Escritura de `firmware_compat` y `firmware_info` desde el panel, con RLS de admin y auditoría.
- Descarte de señales (con motivo), que las quita del panel y de la web pública.
- Sección "Firmware" del panel: último firmware, matriz y señales pendientes.
- Retirada de `firmware_matrix.yaml`, del job y del workflow `firmware-sync` y de su validación en la CI.

**Fuera**
- Detección automática del último firmware (por ejemplo, leyendo la página de Sony). Queda como idea.
- Historial de versiones de una entrada más allá de `admin_audit`.
- Rediseño visual del panel: **SPEC012**. Esta sección sigue el estilo actual del panel.
- Cambios en la web pública: la vista ya filtra los descartes.

## Requisitos funcionales

**RF1 — Escritura con RLS.**
- `firmware_compat`: insert, update y delete para `authenticated` con policies `public.is_admin()` (como en SPEC006 / RF3).
- `firmware_info`: solo update (la fila es única).
- `firmware_signal_dismissals` (RF4): insert y delete para el admin.
- `anon` no cambia: solo lectura de `firmware_compat`, `firmware_info`, `firmware_radar` y `firmware_signals`.

**RF2 — Auditoría.** Trigger `admin_audit_trigger` (SPEC006 / RF4) en las tres tablas. La clave es `id` en `firmware_compat` y `firmware_info`, y `entry_id` en los descartes. Lo que escriben los workers sigue sin auditarse.

**RF3 — Reglas de validación en la BD.** Pasan del validador del YAML (`firmware_matrix/config.py`) a la BD, para que valgan desde cualquier cliente:
- CHECK `not banned_domain(...)` en `firmware_compat.source_url` y en `firmware_info.latest_source_url` (regla legal 5);
- `verified_at` y `latest_verified_at` no pueden ser futuras;
- `repo_full_name`, si se informa, debe ser un repo seguido (`github_repos.tracked`). Lo comprueba un trigger en insert y update (comparación sin distinguir mayúsculas). Dejar de seguir un repo no toca la matriz: la entrada conserva el repo, aunque sus señales se quedan sin releases nuevas.
- Siguen vigentes las comprobaciones de SPEC004: id en kebab-case, `kind`, `state`, URL https y `firmware_min ≤ firmware_max`.

**RF4 — Descartar señales.**
- Tabla `firmware_signal_dismissals`:
  - `entry_id` → `firmware_compat(id)` con `on delete cascade`;
  - `source_url` (la de la release);
  - `reason` (obligatorio, como mucho 300 caracteres);
  - `dismissed_at` y `dismissed_by` (`auth.uid()`);
  - pk `(entry_id, source_url)`.
- La vista `firmware_signals` se redefine con `create or replace` para excluir las señales descartadas. Mantiene las columnas y su orden.
- Una señal descartada desaparece del panel y de la web pública (`/firmware/[version]` y la API).

**RF5 — Aplicar una señal.**
- "Aplicar" abre el formulario de la entrada con los datos ya rellenados:
  - `firmware_min` y `firmware_max` de la señal;
  - `source_url` = la URL de la release;
  - `verified_at` = hoy.
- El admin revisa la fuente, ajusta lo que haga falta y guarda. No se guarda nada sin esa confirmación.
- Al guardar, la verificación queda posterior a la release y la señal deja de cumplir la condición de la vista. Desaparece sola, sin necesidad de descartarla.

**RF6 — Retirada del YAML.**
- Se borran:
  - `workers/config/firmware_matrix.yaml` y el paquete `workers/src/workers/firmware_matrix/`;
  - `jobs/firmware.py` y el job `firmware-sync` de `cli.py`;
  - el workflow `.github/workflows/firmware-sync.yml`;
  - el paso `firmware-sync --check` de la CI;
  - los tests que dependen de todo ello.
- Si `CHECKS` de `cli.py` se queda vacío, se retira también la opción `--check`.
- Se conservan `workers/legal.py` y su test de paridad con la función SQL (SPEC006). Quien importe la lista legal lo hace directamente de `workers.legal`.
- `alerts-build` no cambia: sigue leyendo `firmware_info` y `firmware_compat`. Un cambio hecho en el panel (firmware nuevo, exploit parcheado) genera su alerta en la siguiente ejecución horaria.
- La migración carga en una BD nueva los valores actuales del YAML (`firmware_info` y las entradas `relapse-exploit` y `kstuff-ng`) con `on conflict do nothing`. En producción ya están.

**RF7 — Sección "Firmware" del panel (`/admin/firmware`).**
- **Último firmware**: formulario con versión, fuente, fecha de verificación y "días hasta considerar desfasada una verificación" (`stale_after_days`).
- **Matriz**:
  - tabla de entradas con nombre, tipo, rango (`13.60` o `7.00 – 13.60`, y "en adelante" si no hay máximo), estado, fuente, fecha de verificación y aviso "desfasada" si supera `stale_after_days`;
  - acciones: crear, editar, borrar (con casilla de confirmación) y "Reverificar hoy" (pone `verified_at` a hoy sin cambiar nada más);
  - el repo se elige de una lista de repos seguidos, o se deja vacío.
- **Señales pendientes**:
  - agrupadas por entrada, con título, enlace, fecha y rango declarado frente al de la matriz;
  - acciones "Aplicar" (RF5) y "Descartar" (con motivo).
- **Resumen** (`/admin`): contadores de señales pendientes y de entradas desfasadas.
- Enlace "Firmware" en la navegación del panel.

**RF8 — Validación y acciones en la web.**
- La validación es pura y está en `src/lib/admin/validation.ts`. Reutiliza `parse`/`format` de `src/lib/firmware.ts`. Los errores van en español y nombran el campo:
  - id en kebab-case;
  - versiones válidas y normalizadas ("13.6" → "13.60");
  - mínimo ≤ máximo;
  - URL https;
  - fecha no futura;
  - tipo y estado de las listas.
- Las server actions siguen el patrón de SPEC006:
  - comprueban primero el acceso;
  - validan y escriben con el cliente del usuario (RLS);
  - traducen los errores de la BD (CHECK y trigger de repo) a mensajes legibles;
  - llaman a `updateTag(CACHE_TAGS.radar)` (el tag ya existe en `get-radar.ts`), así que el radar público refleja el cambio en la siguiente carga;
  - vuelven con `?ok=`/`?error=`.
- Los formularios funcionan sin JS.

## Requisitos no funcionales
- La migración es compatible hacia atrás: solo añade policies, grants, CHECK, trigger, una tabla y el filtro de la vista. Antes de desplegar se comprueba que los datos de producción cumplen los CHECK nuevos.
- Accesibilidad como en el resto del panel: etiquetas visibles, estados en texto y no solo en color, y confirmación en lo destructivo.
- Regla legal 5: ninguna fuente de la matriz puede apuntar a un dominio prohibido, tampoco desde el panel.

## Modelo de datos / contratos
- Migración `supabase/migrations/AAAAMMDDhhmmss_firmware_admin.sql`:
  - grants y policies `firmware_compat_admin_<cmd>` y `firmware_info_admin_update`;
  - CHECK `firmware_compat_source_url_legal`, `firmware_info_source_url_legal`, `firmware_compat_verified_not_future` y `firmware_info_verified_not_future`. Los dos últimos usan `current_date`, así que no pueden ir en un CHECK (no es inmutable): se implementan como trigger;
  - trigger `firmware_compat_repo_tracked`;
  - tabla `firmware_signal_dismissals` con RLS (lectura y escritura para el admin) y auditoría;
  - `create or replace view public.firmware_signals` con `not exists` sobre los descartes;
  - carga de los datos iniciales con `on conflict do nothing`.
- Sin cambios en `firmware_radar(fw)` ni en el contrato de `GET /api/firmware`.

## Criterios de aceptación
- **CA1** (pgTAP) `anon` y un autenticado que no es admin no pueden insertar, modificar ni borrar en `firmware_compat`, `firmware_info` ni `firmware_signal_dismissals`. El admin sí, y cada cambio deja una fila en `admin_audit` con antes y después.
- **CA2** (pgTAP) Se rechazan:
  - una fuente con dominio prohibido;
  - una `verified_at` futura;
  - un `repo_full_name` que no está seguido.
- **CA3** (pgTAP) Una señal descartada desaparece de `firmware_signals`, para `anon` y para el admin. Al borrar la entrada se borran sus descartes. Una señal deja de aparecer cuando la entrada se reverifica después de la release.
- **CA4** (pytest y grep) No quedan referencias a `firmware_matrix` ni a `firmware-sync` en `workers/`, `.github/` ni la CI. `alerts-build` sigue generando las alertas de firmware nuevo y de exploit parcheado a partir de las tablas.
- **CA5** (vitest) La validación del formulario de entrada y del de último firmware acepta los casos válidos, normaliza las versiones y rechaza cada caso inválido con un error que nombra el campo.
- **CA6** (`next build` + `next start`, con la BD local):
  - sin sesión, `/admin/firmware` responde 307 al login;
  - con sesión de admin, editar una entrada cambia `/firmware/13.60` en la siguiente carga;
  - "Aplicar" deja el formulario relleno con los datos de la señal;
  - descartar una señal la quita de la página pública;
  - un repo no seguido o un dominio prohibido muestran un error legible.
- **CA7** Despliegue en dos pasos:
  1. Migración y retirada en los workers → CI → `migrate` → `alerts-build` en verde.
  2. Web → Vercel.

  En producción, el panel muestra la matriz real y un cambio de prueba se refleja en el radar (se deshace después).

## Decisiones
- **D1 — Señales: aplicar o descartar** (usuario, 16-12-2026). Aplicar nunca guarda sin revisión humana (RF5), y descartar exige motivo.
- **D2 — Un descarte también oculta la señal en la web pública** (usuario, 16-12-2026). Si un admin la revisó y no aplica, mostrarla solo confunde. Queda auditado.
- **D3 — El último firmware se edita a mano** (usuario, 16-12-2026). La detección automática queda como idea.
  > SPEC017 añade a `/admin/firmware` lo detectado automáticamente desde los repos seguidos. "Confirmar" precarga el formulario de la matriz, que sigue sin guardarse sin revisión (RF5), y "Descartar" pide motivo. Lo que sigue siendo manual es el último firmware de Sony.
- **D4 — La BD manda y el YAML se retira**, igual que en SPEC006. Entre el paso 1 y el paso 2 del despliegue no se puede editar la matriz, pero no se pierde nada: los datos ya están en la BD.

## Preguntas abiertas
- Ninguna por ahora.
