# Tasks — SPEC012

Punto de partida: la prueba de concepto (copia de `apps/web` en el scratchpad del orquestador, `poc/web`). Se reutiliza su código revisado. Se quita el paquete externo `cn`.

Línea base de JS de primera carga (gzip): públicas 137,6 KB, `/admin/login` 134,3 KB, resto de `/admin/*` 137,6 KB.

- [ ] T1 — Base: shadcn/ui (Radix, neutra) con `components.json`, `src/lib/utils.ts` (`cn` local), tokens y `--warning` en `globals.css`, Geist sin Arial, `ThemeScript` en `<head>` y `ThemeToggle` de tres botones. Sin paquete `cn`. (cubre RF1–RF3, CA2, CA3)
- [ ] T2 — Shell del panel: menú lateral con `aria-current` y cajón móvil (`Sheet`) cargado en diferido. `SubmitButton` y `ConfirmDialog` (mejora progresiva: sin JS envía directamente). (cubre RF5, RF6, RF8, CA4)
- [ ] T3 — Panel: login, candidatos (formulario por fila, ignorar suelto, barra de lote fija) y ranking. (cubre RF6, RF7, CA5, CA6)
- [ ] T4 — Panel: alertas y firmware, con confirmación en `removeChannel`, `removeCatalog` y `deleteFirmwareEntry`. (cubre RF6, RF8, CA5, CA7)
- [ ] T5 — Panel: repos, descubrimiento (confirmación en `deleteTopicGroup` y `deleteTextQuery`), historial y resumen. (cubre RF6, RF8, CA5, CA7)
- [ ] T6 — Públicas: cabecera con navegación e interruptor, componente de badges (vigencia y matriz) y `/estado`. (cubre RF4, RF9, CA8)
- [ ] T7 — Públicas: `/firmware/[version]` con la matriz visual (chart de shadcn y tabla equivalente), y su resumen en `/`. (cubre RF10, CA9)
- [ ] T8 — Públicas: `/alertas` y el bloque de alertas de `/` con Bento Grid y tarjetas de vídeo con miniatura. (cubre RF11, CA10)
- [ ] T9 — Ranking: sparklines de actividad desde `github_repo_snapshots` en la ventana `trend_window_days`, con texto alternativo. (cubre RF10, CA9)
- [ ] T10 — Limpieza: retirar `src/lib/admin/ui.ts`, grep de colores sueltos y de `"cn"`, medición final de JS con la tabla de antes y después aquí. (cubre RNF1, RNF4, CA1, CA11, CA14)
- [ ] T11 — Pasada de accesibilidad y sin JS (`ux-design`): teclado, foco, contraste AA en los dos temas y formularios sin JS. (cubre RNF2, RNF3, CA12, CA13)
- [ ] T12 — Skills `ui-design-system` y `data-visualization`, precarga en `frontend` y `ux-design` y actualización de `ux-design.md`. (cubre RF12, CA15)
- [ ] T13 — Despliegue en Vercel y comprobación en producción. Cierre de la spec. (cubre CA16)
