---
name: data-visualization
description: Gráficos de la web de Prospero Codex con los charts de shadcn/ui (Recharts) — úsala antes de añadir o cambiar un gráfico, sparkline o visualización en apps/web. Cubre la carga en diferido de Recharts, los datos resueltos en el servidor, el texto o la tabla equivalente, el teclado, el contraste de los elementos gráficos, los colores por token y el movimiento reducido. Ejemplos, la matriz de firmware y las sparklines del ranking.
---

# Visualización de datos (SPEC012, RF10, D5 y D7)

Manda `docs/SPEC012-sistema-diseno/spec.md`. Los gráficos son los **charts de shadcn/ui sobre Recharts** (D5). HeroUI y Tremor están descartados.

## Arquitectura
- **Datos en el servidor**: el cargador (con `"use cache"`, `cacheTag` y `cacheLife`, como `src/lib/get-ranking.ts`) trae los datos. Una **función pura con tests vitest** en `src/lib/` los transforma en props serializables, y el componente de cliente solo pinta. El cliente nunca carga datos.
- Una sola consulta, sin N+1: `in(...)` más un filtro de fecha, paginando solo por el tope de 1000 filas de PostgREST (ver `src/lib/get-activity-trend.ts`).
- **Recharts en diferido** (D7): la isla del gráfico se importa con `next/dynamic` (`ssr: false`) desde un componente de cliente pequeño. Recharts (~111 KB gzip) **no puede aparecer en `firstLoadChunkPaths`** de ninguna ruta: se comprueba buscando `recharts` en el contenido de esos chunks.
- **Sin CLS**: la caja del gráfico tiene tamaño fijo (`h-8 w-24` en la sparkline) y el `loading` de `dynamic` ocupa lo mismo.
- `src/components/ui/chart.tsx` es el componente de shadcn copiado a mano, que solo importa `recharts` y `cn` local. Se usan `ChartContainer` y `ChartConfig` con colores `var(--token)`.

## Accesibilidad
- **El equivalente sale en el HTML del servidor**, nunca solo dentro del SVG:
  - **tabla** cuando el gráfico es informativo (la matriz: `Table` con `regionLabel` y `<caption>`, en un `<details>` "Ver la matriz como tabla", con fuente y fecha de cada dato);
  - **texto alternativo** cuando es un resumen (la sparkline: "Estrellas en 7 días: de 1429 a 1444, subiendo"). Con menos de 2 puntos, no hay gráfico y se pone "Sin datos suficientes de tendencia".
- Un gráfico **decorativo** (la sparkline) lleva `aria-hidden`, nada enfocable dentro, y su texto no se lee dos veces.
- Un gráfico **interactivo** (la matriz) tiene un solo tab stop con `aria-label`. Las flechas, Inicio y Fin recorren los elementos, Escape limpia, y una región `role="status"` anuncia el activo. La navegación del `accessibilityLayer` de Recharts no avanzaba entre barras, así que la nuestra es propia.
- El estado no depende solo del color: icono y texto en el eje, y la forma de la barra cambia (sólida = funciona, rayada = por confirmar). La matriz del detalle va plegada. Los tramos de `/firmware` (`radar-overview.tsx`) son el ejemplo de gráfico sin Recharts, con barras de CSS y la cifra al lado. Los tonos y etiquetas salen de `src/lib/status.ts`.
- **Contraste**: 3:1 para los elementos gráficos (barras, trazos y líneas de referencia, WCAG 1.4.11) y AA para el texto, en los dos temas. Recharts fija `fill:#666` en los ticks: hay que pasarles `var(--muted-foreground)`.
- `prefers-reduced-motion: reduce` → `isAnimationActive={false}`.
- **No uses la animación de línea de Recharts en un gráfico que se monta al entrar en pantalla**: pinta la línea terminada durante un fotograma antes de dibujarla, y se ve un salto. Usa `isAnimationActive={false}` y revela la línea con CSS. Las sparklines del ranking usan la clase `.spark-wipe` de `globals.css`, un barrido de izquierda a derecha que no se aplica con movimiento reducido.
- **Dibujado al entrar** (SPEC013): la isla del gráfico se monta cuando su caja entra en el viewport (IntersectionObserver en `activity-sparkline.tsx`) y Recharts la anima (`animationDuration` 800, `ease-out`), así que se dibuja delante del usuario. Las barras que no son de Recharts usan `GrowBar`, y las cifras `AnimatedNumber` (ver `ui-design-system`).
- En móvil (375 px) los ticks no se pueden ocultar si hacen falta (`interval={0}`), y las etiquetas no se salen del SVG (`margin`).

## Colores
Solo tokens: `--success-foreground`, `--warning-foreground`, `--destructive`, `--muted-foreground`, `--foreground` y `--chart-1..5`. Nada de hex ni de colores de la paleta. Se mide el contraste del trazo sobre `card` o `background` en claro y en oscuro.

## Dominio
Cada dato del gráfico mantiene su fuente con enlace y fecha en el equivalente (regla 3 de `ps5-scene-domain`). La versión de firmware es numérica y `firmware_max = null` se pinta como "en adelante" (flecha).

## Ejemplos en el repo
- Matriz de firmware: `src/components/radar/firmware-matrix.tsx` (`dynamic`), `firmware-matrix-chart.tsx` (Recharts) y `matrix-table.tsx` (tabla), con los datos de `src/lib/radar-matrix.ts`.
- Sparklines: `src/components/ranking/activity-sparkline.tsx` y `sparkline-chart.tsx`, con los datos de `src/lib/activity-trend.ts` y `get-activity-trend.ts`.
