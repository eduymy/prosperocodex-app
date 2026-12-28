# Tasks — SPEC017 Radar alimentado por los repos seguidos

Orden: de arriba abajo. Despliegue en dos pasos:
1. T1 (migración) va en su propio commit y se aplica en producción con `migrate`.
2. Después va la web (T2–T6).

## BD (`backend`)
- [x] **T1 — Migración del radar detectado.**
  - `repo_categories.radar_kind`, con su CHECK y la semilla en `exploit`, `hen` y `payload` (RF1, D4).
  - Vista `firmware_detected` (security invoker) con `origin` `release`, `readme` o `none`, según D5–D7. Excluye los repos verificados, no seguidos o archivados, y los descartados.
  - Tabla `firmware_detected_dismissals` (repo, `document_id` nulo para los sin rango, motivo, quién y cuándo), con RLS y auditoría, y función de admin para descartar con motivo obligatorio.
  - `firmware_detected_radar(fw)` y `firmware_unranged_radar()` para `anon`. `firmware_radar` no cambia.
  - pgTAP de CA1, CA2 y CA2b, y de los permisos.

  *(RF1–RF3, D3–D7, CA1, CA2, CA2b)*

## Web (`frontend`)
- [ ] **T2 — `radar_kind` en `/admin/categorias`**: selector "Tipo de radar" (ninguno, exploit, HEN o payload) en el alta y la edición. *(RF1, D4)*
- [ ] **T3 — Radar público.**
  - `/firmware`, `/firmware/[version]` y el selector de la portada muestran el bloque "Detectado automáticamente, sin verificar" después de lo verificado, con la fuente, la fecha y "según el README" cuando toca.
  - Al final va el bloque de advertencia "Firmware sin confirmar", muy visible, con icono y texto, con los repos sin rango.
  - Sin JS nuevo.

  *(RF3, D1, D6, D7, CA3)*
- [ ] **T4 — Panel `/admin/firmware`.**
  - Lista de lo detectado con "Confirmar" (formulario de la matriz precargado, que se guarda tras revisarlo) y "Descartar" con motivo.
  - Lista aparte de los repos sin rango, con "Añadir a la matriz" y "Descartar".
  - Todo auditado.

  *(RF4, D7, CA4)*

## Cierre
- [ ] **T5 — Skills y docs** *(orquestador)*:
  - `ps5-scene-domain`, regla 3 (lo detectado es una pista y lo sin rango, un aviso);
  - notas en SPEC004 (D3) y en SPEC011.

  *(RF5)*
- [ ] **T6 — Revisión de diseño** *(ux-design)*: `/firmware`, `/firmware/[version]`, el selector de la portada y `/admin/firmware`, en móvil y escritorio, con tema claro y oscuro. *(CA5)*
- [ ] **T7 — Producción**: `migrate` aplicado, web desplegada y los repos de radar ya seguidos visibles como detectados o sin rango. *(CA6)*
