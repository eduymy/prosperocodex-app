# Scripts de pruebas (`qa`)

Lo que se repite en cada tanda de pruebas de la web. Solo funcionan en local: la BD es la del contenedor de Supabase y la web, `localhost`. Se ejecutan con `node` desde la raíz.

| Script | Qué hace |
|---|---|
| `data.mjs seed\|clean\|status --prefix spec024-qa` | Siembra los casos del radar y de las colas del panel, y borra solo lo de ese prefijo, también su historial. Al limpiar compara los recuentos con los de antes. |
| `check.mjs [--only-build]` | Lint, tipos y tests a la vez; después el build sin caché de datos y el JS de primera carga por ruta. |
| `server.mjs start\|stop [--port 3460]` | Levanta `next start` y espera a que responda. Solo para lo que ha arrancado. |
| `http.mjs [ruta=código …]` | Códigos de estado y redirecciones. Sin rutas, comprueba las habituales. |
| `pages.mjs <ruta …> [--admin] [--nojs] [--open] [--widths 320,375,1280] [--themes light,dark] [--shots <carpeta>]` | Cada página en todos los anchos y temas: desborde, CLS, contraste, `id` repetidos y errores de consola. |
| `lib.mjs` | Ayudas para los scripts propios de una spec: `open`, `go`, `main`, `text`, `sql`, `trackCls`, `pool`. |

## Orden
```bash
node scripts/qa/data.mjs seed --prefix spec024-qa   # antes del build: el radar se cachea
node scripts/qa/check.mjs
node scripts/qa/server.mjs start
node scripts/qa/http.mjs
node scripts/qa/pages.mjs . firmware "firmware?fw=13.60" --nojs --open
node scripts/qa/pages.mjs admin admin/revisar/detectado --admin
node scripts/qa/server.mjs stop
node scripts/qa/data.mjs clean --prefix spec024-qa
```

## A tener en cuenta
- **Rutas sin la barra inicial** (`firmware/13.60`; `.` es la portada): Git Bash convierte `/firmware` en una ruta de Windows.
- `pages.mjs` no sustituye a probar: no mide el contraste sobre imágenes ni recorre los formularios. El camino de cada criterio se escribe aparte, en el scratchpad, con `lib.mjs`.
- Los fallos al cargar imágenes externas salen como nota (`images`), no como error: los repos de prueba no existen en GitHub.
- Los ajustes del panel no llevan prefijo: quien los cambie anota el valor anterior y lo restaura. `clean` avisa si los recuentos no cuadran.
- Los logs y los pids están en la carpeta temporal del sistema, en `prospero-qa/`.
- Un caso que sirva para más de una spec se añade a `data.mjs`; lo demás se queda en el scratchpad.
