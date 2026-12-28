# SPEC003 — Ranking de apps (Score de actividad)
Estado: done   ·   Depende de: SPEC002

## Contexto
SPEC002 deja en `github_repos` las métricas actuales de cada repo seguido y en `github_repo_snapshots` su histórico cada 6 h. Ordenar solo por estrellas premia a proyectos antiguos o abandonados: Relapse-Exploit tiene más estrellas que nadie y está archivado. Hace falta un **Score de actividad** que combine popularidad, actividad reciente y frescura de las releases. Ese Score alimenta la primera pantalla visible de la app: el bloque **"Top apps activas"** del dashboard "Pulso de la Scene".

## Objetivo
- Calcular un Score de 0 a 100 por repo, con métricas normalizadas y pesos configurables.
- Mostrarlo en la portada como un ranking filtrable por categoría, con la última release y la tendencia de cada app.

## Alcance

**Dentro**
- Tabla `score_settings` (pesos y parámetros) y vista `app_ranking` (Score, componentes, rangos y tendencia).
- Dashboard en `/` con la sección "Top apps activas", filtro de categoría y sección de archivados.
- Ruta `GET /api/ranking`.
- Mover la página de estado a `/estado`.

**Fuera**
- Radar de firmware: SPEC004.
- Feed de alertas: SPEC005.
- Página de detalle por app y gráficos del histórico.
- Autenticación y personalización.
- Ajustar los pesos desde la UI (solo por migración).

## Requisitos funcionales

**RF1 — Tabla `score_settings`.** Una sola fila (`id = 1`, con CHECK) con:
| Columna | Valor inicial | Significado |
|---|---|---|
| `w_stars` | 0.30 | peso de la popularidad |
| `w_commits` | 0.40 | peso de la actividad (commits de los últimos 30 días) |
| `w_recency` | 0.30 | peso de la frescura de la última release |
| `recency_half_life_days` | 30 | días en los que la recencia cae a la mitad |
| `fallback_factor` | 0.50 | multiplicador de la recencia cuando se usa el último commit en lugar de una release |
| `trend_window_days` | 7 | ventana de la tendencia de estrellas |

- CHECK: pesos ≥ 0 y `w_stars + w_commits + w_recency = 1`; `recency_half_life_days > 0`; `0 ≤ fallback_factor ≤ 1`; `trend_window_days > 0`.
- Lectura pública. Solo se modifica con migraciones (regla de `AGENTS.md`), que pasan por la CI y por la aprobación del job `migrate`.

**RF2 — Fórmula.** Para cada repo con `tracked = true`:
- `stars_n = ln(1 + stars) / max(ln(1 + stars))`
- `commits_n = ln(1 + commits_30d) / max(ln(1 + commits_30d))`
- `recency_n`:
  - si tiene release: `0.5 ^ (días desde latest_release_at / recency_half_life_days)`;
  - si no tiene release pero sí commits: `fallback_factor × 0.5 ^ (días desde last_commit_at / recency_half_life_days)`;
  - si no tiene ninguno de los dos: `0`.
- `score = 100 × (w_stars·stars_n + w_commits·commits_n + w_recency·recency_n)`, redondeado a 1 decimal.

Los máximos de la normalización se calculan **solo sobre repos seguidos no archivados**. Si un máximo es 0 (por ejemplo, nadie tiene commits), ese componente vale 0. Las métricas nulas cuentan como 0.

**RF3 — Vista `app_ranking`.** Vista con `security_invoker = true` y lectura pública. Una fila por repo seguido con:
- identidad: `full_name`, `html_url`, `category`, `description`, `archived`;
- métricas: `stars`, `forks`, `commits_30d`, `latest_release_tag`, `latest_release_at`, `last_commit_at`, `last_synced_at`;
- Score: `score`, `stars_n`, `commits_n`, `recency_n` y `recency_source` (`release`, `commit` o `none`);
- rangos (solo no archivados; NULL en archivados): `rank` (global) y `category_rank` (dentro de su categoría), ordenados por `score` desc y, en caso de empate, por `stars` desc y `full_name`;
- tendencia: `stars_delta`, las estrellas actuales menos las del snapshot más antiguo dentro de la ventana `trend_window_days`. Es NULL si no hay snapshots con al menos `trend_window_days − 1` días de antigüedad, para no mostrar tendencias de un solo día.

**RF4 — Dashboard "Pulso de la Scene" en `/`.**
- Cabecera con el nombre de la app, el subtítulo "Pulso de la Scene" y la hora del último sync ("actualizado hace 2 h"), a partir del máximo de `last_synced_at`.
- Sección **"Top apps activas"**:
  - pestañas de categoría, "Todas" más las categorías con algún repo, mediante el parámetro de URL `?categoria=<slug>`; una categoría desconocida muestra "Todas";
  - una fila por app no archivada, ordenada por `rank` (o por `category_rank` si hay filtro). Cada fila muestra: posición, nombre (enlace a GitHub), etiqueta de categoría, barra de Score con su valor numérico, estrellas, commits en 30 días, la última release (tag y fecha relativa en español, por ejemplo "hace 3 días"; "sin releases" si no hay, con una nota de que la recencia viene del último commit) y la tendencia ("▲ +12 ★ en 7 días", oculta si es NULL o 0).
- Sección **"Archivados"** al final, si hay alguno en la categoría elegida: misma fila, sin posición ni barra de Score, con la etiqueta "Archivado".
- Estado vacío ("Todavía no hay datos de GitHub") si la vista no devuelve filas. Si falla la consulta, un mensaje de error discreto, sin romper la página.
- Nombres de categoría en español: HEN, Exploits, Payloads, Gestores de juegos, Emuladores, Temas, Red, Herramientas.

**RF5 — Página de estado en `/estado`.** El contenido actual de `/` (estado de la BD y último run) se mueve a `/estado`, con un enlace discreto en el pie del dashboard. `/api/health` no cambia.
> Cambiado en SPEC014: `/estado` ya no existe. Redirige con un 308 a `/admin`, donde se muestra el estado, y el pie no lo enlaza.

**RF6 — `GET /api/ranking`.** Devuelve `{ updatedAt, items: [...], archived: [...] }` con los campos de RF3 que usa la UI. Acepta `?categoria=`; una categoría inválida devuelve 400. Comparte la función de datos con la página.

**RF7 — Caché.** La lectura de la vista se hace en una función con `"use cache"` y `cacheLife` de 1 hora (Cache Components de Next 16), porque los datos solo cambian cada 6 h. `updatedAt` refleja el último sync, no la hora del render.

## Requisitos no funcionales
- **Coste 0**: sin servicios nuevos. Una sola consulta a la vista por render, como máximo una vez por hora gracias a la caché.
- **Accesibilidad**: las barras de Score llevan su valor en texto, las pestañas son enlaces navegables con teclado y el contraste es AA.
- **Responsive**: la tabla pasa a tarjetas en móvil.
- **Seguridad**: la web sigue usando solo la clave `anon` y la vista no expone `sync_error` (RLS y grants según el patrón de SPEC002).
- **Rendimiento**: con cientos de repos, la vista responde en < 100 ms (sin índices nuevos; se revisa si crece).

## Modelo de datos / contratos
- Migración `supabase/migrations/20261217000100_ranking.sql`: tabla `score_settings` + fila inicial, vista `app_ranking`, grants de lectura para `anon`.
- Web:
  - `src/lib/ranking.ts`: tipos, etiquetas de categoría y formato de fechas relativas y de tendencia (funciones puras); `src/lib/get-ranking.ts`: lectura de la vista con caché;
  - `src/app/page.tsx` (dashboard);
  - `src/app/estado/page.tsx`;
  - `src/app/api/ranking/route.ts`;
  - componentes en `src/components/ranking/`.

### Ejemplo con datos reales
Calculado sobre la base de datos local el 15-12-2026 con los parámetros iniciales:

| # | Repo | ★ | Commits 30 d | Recencia | Score |
|---|---|---|---|---|---|
| 1 | phantomptr/ps5upload | 1782 | 137 | release hace 1 d | 99.3 |
| 2 | EchoStretch/kstuff-ng | 1412 | 83 | release hace 11 d | 88.5 |
| 3 | mihawk-99/PS5_RetroArch | 477 | 81 | release hace 23 d | 77.9 |
| 4 | Swordpdf/PS5SX2 | 1746 | 24 | release hace 16 d | 76.8 |
| 5 | Press5elect/Crux2 | 31 | 63 | release hace 2 d | 76.1 |
| 6 | aydencharles/onionHEN | 747 | 4 | release hace 1 d | 68.9 |
| 7 | itsRealZhi/ZhiThemes | 217 | 21 | sin releases → commit | 55.7 |
| 8 | drakmor/ShadowMountPlus | 1747 | 2 | release hace 37 d | 51.7 |
| 9 | Blaze414/ps5-theme | 49 | 0 | release hace 46 d | 25.9 |
| — | ntfargo/Relapse-Exploit | 2758 | 0 | archivado | (sin rango) |

Crux2, con 31 estrellas, supera a proyectos mucho más populares por su actividad. ShadowMountPlus, con 1747 estrellas pero 2 commits en 30 días, cae a la 8.ª posición.

## Criterios de aceptación
- **CA1** `score_settings` rechaza pesos que no suman 1, valores negativos y una segunda fila.
- **CA2** Con un conjunto de repos de prueba (fixture SQL), `app_ranking` devuelve los `score`, `stars_n`, `commits_n` y `recency_n` esperados (tolerancia de 0.1 en el Score), calculados a mano en el propio test.
- **CA3** Un repo sin releases usa `recency_source = 'commit'` con el `fallback_factor` aplicado. Un repo sin releases ni commits tiene recencia 0.
- **CA4** Los repos archivados aparecen en la vista con `rank` y `category_rank` NULL y no afectan a los máximos de la normalización.
- **CA5** Los repos con `tracked = false` no aparecen.
- **CA6** `stars_delta` es NULL sin histórico suficiente y vale la diferencia correcta con snapshots de 7 días o más.
- **CA7** El rol `anon` puede leer `app_ranking` y `score_settings`, pero no modificar `score_settings`.
- **CA8** Tests de vitest: fechas relativas en español, formato de la tendencia, etiquetas de categoría y validación de `?categoria=`.
- **CA9** En local, `/` muestra el ranking ordenado igual que la vista, `?categoria=emulator` filtra con su propia numeración, los archivados salen al final, `/estado` muestra el health y `/api/ranking?categoria=xxx` devuelve 400.
- **CA10** Tras desplegar (migración aplicada por el job `migrate`), la portada en Vercel muestra el ranking con los datos reales.

## Decisiones
- **D1 — Vida media de la recencia: 30 días.** Una release de hace un mes vale 0.5 y una de hace tres meses, unos 0.13. Es el valor inicial de `recency_half_life_days`.
- **D2 — Ventana de la tendencia: 7 días.** Con snapshots desde el 15-12-2026, la tendencia empezará a mostrarse hacia el 21-12-2026. Hasta entonces, `stars_delta` es NULL y la UI la oculta.
- **D3 — Score visible: barra y número.** El número (0–100, con 1 decimal) acompaña a la barra y además le sirve de texto accesible.
