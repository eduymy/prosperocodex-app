/**
 * Applies the saved theme (`localStorage.theme`: "light" | "dark" | "system") to <html> while the
 * browser parses the HTML, before the first paint. It is a plain inline script, not a hook, so the
 * root layout stays static and prerenderable (no cookies() read, see Next guide
 * "preventing-flash-before-hydration"). The <html> tag carries suppressHydrationWarning because of it.
 */
const SCRIPT = `(function(){try{var t=localStorage.getItem("theme");var d=t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.classList.toggle("dark",d);r.style.colorScheme=d?"dark":"light"}catch(e){}})()`;

export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}
