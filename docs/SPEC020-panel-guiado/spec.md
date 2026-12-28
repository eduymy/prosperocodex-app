# SPEC020 — Panel guiado y simplificado
Estado: in-progress   ·   Depende de: SPEC006, SPEC011, SPEC012, SPEC014, SPEC016, SPEC017, SPEC019

## Contexto
El panel ha crecido spec a spec y hoy tiene diez secciones: Resumen, Candidatos, Repos seguidos, Categorías, Firmware, Descubrimiento, Alertas, Ranking, Búsqueda e Historial. Al usuario le resulta lioso y tedioso (28-12-2026). Lo que más le pesa es revisar candidatos, mantener el firmware y saber qué toca hacer.

Lo que hay detrás, visto en el código:
- El Resumen cuenta lo pendiente, pero sus contadores no enlazan a ninguna parte, y no incluye lo detectado por el radar (SPEC017).
- Candidatos es una tabla de hasta 50 filas, y cada una lleva su selector de categoría y su motivo obligatorio para ignorar.
- Un repo nuevo de exploit, HEN o payload obliga a pasar por tres pantallas.
- Firmware reúne en una sola página el último firmware, las señales, lo detectado, lo que no tiene rango, la matriz y un formulario de diez campos.
- Las tareas diarias y la configuración que casi no se toca están mezcladas y tienen el mismo peso en el menú.

## Objetivo
Que al entrar en el panel se vea qué hay que hacer, que cada tarea se resuelva de una en una con la información a la vista y pocos clics, y que la configuración quede aparte, en Ajustes.

## Alcance
**Dentro**
- Inicio como bandeja de tareas y menú con menos secciones.
- Revisión de uno en uno de los candidatos y del firmware.
- Ajustes con apartados y lo avanzado plegado.
- Redirección de las rutas antiguas del panel.

**Fuera**
- Cambiar los workers, los conectores o las reglas de dominio.
- Lanzar ingestas desde el panel (D5 de SPEC006).
- Un asistente único que mezcle todas las tareas (descartado en D1).
- Avisos por email o push, y varios roles de administrador.
- El rediseño de la cabecera pública y el logo.

## Decisiones (del usuario, 28-12-2026)
- **D1 — Bandeja y de uno en uno.** El inicio lista las tareas pendientes con su cantidad. Al entrar en una, los elementos salen de uno en uno, con su información y botones grandes. Al decidir se pasa solo al siguiente, y se ve cuánto queda.
- **D2 — El firmware es una tarea posterior.** Al aprobar un repo solo se elige su categoría. Cuando la ingesta trae sus releases, aparece en la bandeja "Confirmar firmware" con el rango relleno.
- **D3 — Ajustes por apartados, con lo avanzado plegado.** Cada ajuste explica en una frase para qué sirve. Los técnicos (pesos, semividas, límites) quedan en "Avanzado".
- **D4 — Prioridad.** Primero la bandeja, los candidatos y el firmware; después, Ajustes. Es el orden de implementación, no de entrega (D6).
- **D5 — Confirmar guarda directamente** (antes P1). La pantalla de revisión enseña todos los valores que se van a guardar, así que ella misma es la revisión que piden SPEC011 (D1, RF5) y SPEC017 (RF4). Siempre hay un "Editar antes". Sin rango no hay confirmación directa: el admin tiene que escribirlo.
- **D6 — Una sola entrega** (antes P2). La web se despliega completa, con las dos partes. La migración va antes, en su propio paso.
- **D7 — Sin atajos de teclado** de una letra por ahora (antes P3). La navegación normal con teclado sí es obligatoria (RNF3).

## Requisitos funcionales
- **RF1 — Menú.** Pasa de diez a cinco entradas:

  | Entrada | Qué reúne |
  |---|---|
  | Inicio | Bandeja de tareas y aviso del estado del sistema |
  | Repos | Seguidos, y candidatos pendientes, aprobados e ignorados (la lista completa) |
  | Firmware | Matriz de compatibilidad y descartes |
  | Ajustes | Toda la configuración (RF7) |
  | Actividad | Estado del sistema, últimas ingestas, resumen de transcripciones (hoy en Búsqueda) e historial de cambios |

- **RF2 — Bandeja.** `/admin` muestra las tareas en este orden, cada una con su cantidad, una frase y el botón "Revisar":
  1. candidatos (y cuántos son sensibles);
  2. firmware detectado por confirmar;
  3. señales de firmware;
  4. repos sin rango;
  5. entradas de la matriz desfasadas.

  Lo que tiene cero no ocupa sitio, y si no hay nada pendiente se dice claramente. Los errores de fuentes, canales y repos salen aparte, como avisos con enlace a donde se arreglan. El estado del sistema se resume en una línea, y solo se despliega si no está bien.
- **RF3 — Revisión de uno en uno.** Una pantalla común en `/admin/revisar/<cola>`:
  - un elemento, su información, los botones de decisión y "Quedan N";
  - "Saltar" pasa al siguiente sin decidir; lo saltado sigue pendiente;
  - al decidir se va al siguiente, con un aviso de lo hecho;
  - ese aviso lleva "Deshacer" tras aprobar o ignorar un candidato, confirmar algo detectado (borra la entrada recién creada) y descartar. Aplicar una señal y reverificar se corrigen editando la entrada, que el aviso enlaza;
  - al acabar, un resumen y el enlace a la siguiente tarea con pendientes;
  - si otro cambio ya resolvió el elemento, se avisa y se sigue.
- **RF4 — Candidatos.**
  - Se ve el nombre, el enlace, la descripción, las estrellas, el último push, los topics y por qué se encontró. Los sensibles van primero, con la advertencia de comprobar que no enlazan juegos ni PKGs.
  - Aprobar: la categoría sugerida viene marcada y las demás están a un clic. Sin sugerencia, hay que elegir.
  - Ignorar: el motivo sigue siendo obligatorio (SPEC006), pero se elige entre motivos frecuentes, con "Otro" para escribirlo.
  - La lista completa, con búsqueda e ignorar en lote, sigue disponible en Repos.
- **RF5 — Firmware.** Las cuatro colas comparten la pantalla de RF3:
  - **Detectado**: rango, fuente con fecha y de dónde sale (release, README o estimado por IA). Confirmar (guarda directamente, D5), "Editar antes" o descartar con motivo.
  - **Señales**: rango actual frente al declarado, uno al lado del otro. Aplicar (guarda directamente, D5), "Editar antes" o descartar.
  - **Sin rango**: escribir el rango y la fuente, o descartar.
  - **Desfasadas**: abrir la fuente y "Sigue igual" (reverifica hoy) o editar.

  El formulario de edición enseña primero el rango, el estado y la fuente. El identificador, el tipo y las notas van en "Más campos".
- **RF6 — Descartes del radar.** Firmware lista lo descartado (señales y detectado) y permite restaurarlo. Hoy lo detectado no se puede restaurar.
- **RF7 — Ajustes.** `/admin/ajustes` con apartados: Categorías, Descubrimiento, Alertas (ajustes, tipos y ocultar alertas activas), Fuentes (canales de YouTube y catálogos), Ranking, Búsqueda y Firmware (último publicado y días de caducidad). Cada apartado tiene su ruta y sigue D3. No se pierde ningún ajuste actual.
- **RF8 — Rutas antiguas.** Las rutas actuales redirigen a su sitio nuevo y conservan los parámetros que sigan teniendo sentido. No queda ningún enlace interno a ellas.
- **RF9 — Skills y docs.** `ui-design-system` recoge la pantalla de revisión, la bandeja y el menú nuevo. Se anota en SPEC006, SPEC011, SPEC014 y SPEC017 qué pantalla cambió.

## Requisitos no funcionales
- **RNF1 — Seguridad.** Sin cambios en RLS ni en la auditoría: cada decisión y cada "Deshacer" quedan en el historial, y las server actions comprueban el acceso primero.
- **RNF2 — JS.** Las rutas del panel no pasan de 157,6 KB de primera carga (límite de SPEC012; hoy están en unos 154). La revisión se resuelve en el servidor, con formularios nativos y la posición en la URL.
- **RNF3 — Accesibilidad.** WCAG 2.2 AA. Al pasar de elemento, el foco va al título del nuevo y se anuncia. Todo se maneja con teclado y desde el móvil (375 px).
- **RNF4 — Legal.** La información del repo se muestra como texto, sin convertir en enlaces las URLs de terceros.
- **RNF5 — Compatibilidad.** Migración solo aditiva y despliegue en dos pasos.

## Modelo de datos / contratos
- Las colas salen de lo que ya existe: `github_candidates`, `firmware_detected`, `firmware_signals` y `firmware_compat` con `stale_after_days`. No hay tabla de tareas.
- Función nueva `admin_reopen_candidate(candidate_id uuid)`: devuelve a pendiente un candidato aprobado o ignorado y, si estaba aprobado, deja de seguir su repo en la misma transacción. La usa "Deshacer".
- Los motivos frecuentes son textos fijos de la interfaz. En la BD se sigue guardando el motivo como texto.

## Criterios de aceptación
- **CA1** — Con pendientes en varias colas, `/admin` las muestra en el orden de RF2 con la cantidad correcta, y cada "Revisar" abre su cola. Sin pendientes, lo dice (navegador).
- **CA2** — Un candidato con categoría sugerida se aprueba con un solo clic, y se ignora con dos (motivo frecuente e "Ignorar"). En ambos casos aparece el siguiente sin volver a la lista (navegador).
- **CA3** — "Deshacer" devuelve el candidato a pendientes y, si estaba aprobado, su repo deja de seguirse. Queda auditado (pgTAP y navegador).
- **CA4** — Un repo de HEN aprobado cuya release declara un rango aparece en "Firmware detectado" y se confirma con un clic y sin salir de la cola. Lo guardado coincide con lo que mostraba la pantalla. "Deshacer" lo devuelve a la cola. Después de confirmar, sale como verificado en `/firmware/<v>` (navegador, con datos temporales).
- **CA5** — Las señales, los repos sin rango y las entradas desfasadas se resuelven desde su cola, y un descarte se puede restaurar (navegador).
- **CA6** — Todos los campos de configuración actuales están en Ajustes y se guardan (lista de comprobación, campo a campo, en `tasks.md`).
- **CA7** — Cada ruta antigua redirige a la nueva, comprobado con `next build` + `next start`, y un grep no encuentra enlaces internos a las antiguas.
- **CA8** — RNF2 medido. Revisión de `ux-design` a 375 y 1280 px, en claro y oscuro, con teclado.
- **CA9** — Verificación completa en verde.
- **CA10** — Producción: migración aplicada, web desplegada y el usuario completa una revisión real de candidatos y otra de firmware.

## Preguntas abiertas
Ninguna (P1–P3 resueltas en D5–D7).
