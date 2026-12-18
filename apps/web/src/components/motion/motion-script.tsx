/**
 * Marks <html data-motion="on"> while the HTML is parsed, before the first paint, when scripts run and
 * the user has not asked for reduced motion. The CSS in `globals.css` hides `[data-reveal]` elements
 * ONLY under that attribute, so without JS (or with `prefers-reduced-motion: reduce`) the server HTML is
 * fully visible. Same pattern as `ThemeScript`: a plain inline script that keeps the layout static.
 */
const SCRIPT = `(function(){try{if(!matchMedia("(prefers-reduced-motion: reduce)").matches)document.documentElement.setAttribute("data-motion","on")}catch(e){}})()`;

export function MotionScript() {
  return <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}
