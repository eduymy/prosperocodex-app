# Tasks — SPEC021 Remates del panel

La migración va antes, en su propio commit (`migrate`). La web, T2–T6, va en una sola entrega.

**Qué se puede hacer a la vez**: T1 (`backend`), T2, T3 y T4 no comparten ficheros. `qa` prueba T2–T4 juntas y es el único que compila.

## BD (`backend`)
- [ ] **T1 — Lote seguro.** `admin_ignore_candidates` con `state = 'pending'`, misma firma, permisos y errores. pgTAP: lote mixto (pendiente, aprobado e ignorado), el repo del aprobado sigue en seguimiento, el motivo del ya ignorado no cambia, número devuelto y auditoría solo de lo cambiado. *(RF1, CA1, RNF1)*

## Web (`frontend`)
- [ ] **T2 — Candidatos.**
  - Aviso del lote con los ignorados y los que ya estaban resueltos; si son cero, se dice que no ha cambiado nada. Funciona también con la función antigua de la BD.
  - Página fuera de rango en las tres listas: primera página con aviso, con el patrón de `audit-history.tsx`.
  - En pantallas estrechas, lista de pendientes compacta con "Revisar" (`reviewHref` con el `item` del candidato). La casilla y la barra del lote siguen funcionando.

  *(RF1, RF3, RF7, D3, CA1, CA3, CA6)*
- [ ] **T3 — Firmware.**
  - "Reverificar hoy": enlace a la señal si hay pendientes, y el servidor se niega (reutiliza `entrySignals` y `pendingSignalsText`).
  - Edición: aviso con el número de señales que dejarán de verse y su enlace.
  - "Nueva entrada" en un `<details>` nativo, abierto en los casos de RF5. `#editar` sigue llegando.
  - Matriz en tarjetas en pantallas estrechas, con el mismo HTML y sin perder la semántica de tabla para lectores de pantalla.

  *(RF2, RF5, RF6, D1, D2, CA2, CA5, CA6)*
- [ ] **T4 — `/buscar` sin avisos.** Encontrar la causa antes de cambiar nada (sospecha: `new Date()` en `getSearchData`). La hora se lee solo al atender la petición, y la clave de caché sigue redondeada a la hora. *(RF4, CA4)*

## Cierre
- [ ] **T5 — Pruebas** *(qa)*: CA1–CA6, regresión de las colas y de `/buscar`, y medición de JS. *(RNF2)*
- [ ] **T6 — Revisión de diseño** *(ux-design)*: Firmware y Repos a 375 y 1280 px, en claro y oscuro, con teclado. *(RNF3, CA7)*
- [ ] **T7 — Verificación y producción** *(orquestador)*: verificación completa, `/code-review`, skills y docs si cambia algo, despliegue y prueba del usuario. *(CA7, CA8)*
