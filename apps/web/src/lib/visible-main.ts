/**
 * The `#contenido` of the page on screen. Next keeps previous pages hidden in the DOM with the same id, so
 * `getElementById` may return one of those.
 */
export function visibleMain(): HTMLElement | undefined {
  return Array.from(document.querySelectorAll<HTMLElement>('[id="contenido"]')).find((el) => el.getClientRects().length > 0);
}
