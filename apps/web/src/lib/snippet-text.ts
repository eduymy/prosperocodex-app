/**
 * SPEC009 / T10b — Raw README Markdown and HTML to plain text for the search snippets. Pure; the
 * result is still painted as text, never as HTML. Chunks are cut by size, so a piece may start or end
 * in the middle of a tag, a link or a code block. Every pattern is linear enough for long texts.
 */

/** Real HTML elements only: `<firmware>`, `<PS5-IP>` or `a < b` are not tags and stay. */
const TAGS =
  "a|abbr|address|article|aside|audio|b|bdi|bdo|big|blockquote|br|button|caption|center|cite|code|col|colgroup|data|dd|del|details|dfn|div|dl|dt|em|fieldset|figcaption|figure|font|footer|form|h[1-6]|header|hr|i|iframe|img|input|ins|kbd|label|legend|li|main|map|mark|meta|nav|object|ol|optgroup|option|output|p|picture|pre|q|rp|rt|ruby|s|samp|section|small|source|span|strike|strong|sub|summary|sup|svg|table|tbody|td|tfoot|th|thead|time|tr|tt|u|ul|var|video|wbr";
/** Also common placeholders ("cp <source> <dest>"): removed only with attributes or a closing tag. */
const AMBIGUOUS = new Set(
  "a address button caption code data footer form header input label legend main map object option output q s section source summary table time var".split(" "),
);

const ATTRS = `(?:(?=[\\s/])(?:"[^"]*"|'[^']*'|[^<>"'])*)?`;
const TAG = new RegExp(`<(/?)(${TAGS})(?![\\w-])(${ATTRS})>`, "gi");
const UNCLOSED_TAG = new RegExp(`<(?:${TAGS})(?![\\w-])([^<>]*)$`, "i");
/** `[text](url "title")`, with one level of brackets in the text and of parentheses in the url. */
const URL_PART = `\\((?:[^()\\s]|\\([^()\\s]*\\))*(?:\\s+"[^"\\n]*")?\\)`;
const TEXT_PART = `\\[((?:[^\\[\\]]|\\[[^\\[\\]]*\\])*)\\]`;
const IMAGE = new RegExp(`!${TEXT_PART}${URL_PART}`, "g");
const LINK = new RegExp(`${TEXT_PART}${URL_PART}`, "g");
const FENCE = /^\s*(?:```|~~~)\s*([^`~\s]*)\s*$/;
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—", ndash: "–", bull: "•", middot: "·", hellip: "…", rarr: "→", larr: "←", times: "×", deg: "°", copy: "©", reg: "®", trade: "™" };

/** The tail of a tag whose start fell in the previous chunk: `…="x" width="10">`. */
function dropTagTail(whole: string, head: string): string {
  const attribute = /(?:href|src|srcset|alt|width|height|align|title|target|style|class|rel)\s*=\s*["']/i.test(head);
  return attribute || /^[^\s"'=`]*["']\s*\/?$/.test(head) ? "" : whole;
}

function stripHtml(text: string): string {
  const closed = new Set<string>();
  for (const m of text.matchAll(/<\/([a-z][a-z0-9]*)\s*>/gi)) closed.add(m[1].toLowerCase());
  return text
    .replace(/<!--[\s\S]*?(?:-->|$)/g, " ")
    .replace(TAG, (whole, slash: string, name: string, attrs: string) => {
      const tag = name.toLowerCase();
      return slash || !AMBIGUOUS.has(tag) || closed.has(tag) || attrs.includes("=") ? " " : whole;
    })
    // After the whole tags, so that a ">" inside an attribute of one of them is not taken for a tail.
    .replace(/^([^<>\n]*)>/gm, dropTagTail)
    .replace(UNCLOSED_TAG, (whole, rest: string) => (rest === "" || rest.includes("=") ? "" : whole))
    .replace(/<\/[a-z0-9]*$/i, "")
    .replace(/<(https?:\/\/[^<>\s]+)>/gi, "$1");
}

function stripLinks(text: string): string {
  return (
    text
      // Images (and so badges: a link around an image is left empty and goes too).
      .replace(IMAGE, "")
      .replace(LINK, "$1")
      // Cut by the chunker: at the end `![alt](ht…` or `[text](ht…`; at the start `…xt](url)`.
      .replace(/!\[[^\[\]\n]*(?:\]\([^()\s]*)?$/, "")
      .replace(/\[([^\[\]\n]*)\]\([^()\s]*$/, "$1")
      .replace(/\]\((?:https?:|#|[\w.~-]*[/#.])[^()\s]*\)/g, "")
      .replace(/^[^\s()[\]]*\/[^\s()[\]]*\)/, "")
      // Reference links and their definitions.
      .replace(/^[ \t]*\[[^\]\n]+\]:[ \t]*<?(?:https?:|#|\.{0,2}\/)\S*.*$/gm, "")
      .replace(/(?<![\p{L}\p{N}\]])!?\[([^\[\]\n]*\p{L}[^\[\]\n]*)\]\[[^\[\]\n]*\]/gu, "$1")
  );
}

function stripMarkdown(text: string): string {
  return (
    stripLinks(text)
      // Headings (two or more "#" also in the middle of a line, where the chunker joined them).
      .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
      .replace(/(?<=\s)#{2,6}(?=\s)/g, "")
      // Quotes, admonitions, rules and list bullets.
      .replace(/^[ \t]*(?:>[ \t]?)+/gm, "")
      .replace(/\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/gi, "")
      .replace(/^[ \t]*([-*_=])(?:[ \t]*\1){2,}[ \t]*$/gm, "")
      .replace(/^[ \t]*[*+-][ \t]+/gm, "• ")
      // Tables: separator rows go, and the pipes of the other rows become dots.
      .replace(/\|?(?:[ \t]*:?-{2,}:?[ \t]*\|)+(?:[ \t]*:?-{2,}:?)?/g, " ")
      .replace(/^[ \t]*\|.*$|^.*\|.*\|[ \t]*$/gm, (row) => row.replace(/(?:[ \t]*\|)+[ \t]*/g, " · ").replace(/^ · | · $/g, ""))
      // Empty cells of a row cut in the middle ("a || b" has no space and stays).
      .replace(/\|(?:[ \t]+\|)+/g, "·")
      // Emphasis. "snake_case", "__init__", "*.elf" and "**/x" are not.
      .replace(/~~(?=\S)([^~\n]+?)~~/g, "$1")
      .replace(/(?<![\p{L}\p{N}*\\/.])\*\*(?=[^\s*/.])((?:(?!\*\*)[^\n])+?)(?<=[^\s/])\*\*(?![\p{N}*/])/gu, "$1")
      .replace(/(?<![\p{L}\p{N}_])__(?=[^\s_])([^_\n]*[ \t][^_\n]*)(?<=\S)__(?![\p{L}\p{N}_])/gu, "$1")
      .replace(/(?<![\p{L}\p{N}*\\/.])\*(?=[^\s*/.])([^*\n]*?[^\s*\\/])\*(?![\p{L}\p{N}*])/gu, "$1")
      .replace(/(?<![\p{L}\p{N}_\\])_(?=[^\s_])([^_\n]*?[^\s_])_(?![\p{L}\p{N}_])/gu, "$1")
      // Halves of a pair cut by the chunker.
      .replace(/(?<![\p{L}\p{N}*/])\*\*(?=[\p{L}"“(])|(?<=[\p{L}:.!?)…])\*\*(?![\p{L}\p{N}*/])/gu, "")
      .replace(/(?<=[^\d\s] )\*\*(?= [^\d\s])/g, "")
      .replace(/\\([_*[\]#`~>|.!()-])/g, "$1")
  );
}

export function cleanMarkup(content: string): string {
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  const fences = lines.flatMap((line) => FENCE.exec(line)?.slice(1, 2) ?? []);
  // An odd number of fences starting with a bare one: the chunk begins inside a code block, unless
  // what comes before that fence reads as Markdown.
  const lead = lines.slice(0, Math.max(0, lines.findIndex((line) => FENCE.test(line)))).join("\n");
  let inCode = fences.length % 2 === 1 && fences[0] === "" && !/^#{2,6} |^\||\*\*|\]\(/m.test(lead);
  // Code is set aside so that nothing below rewrites commands or XML samples.
  const kept: string[] = [];
  const keep = (code: string) => `\u0000${kept.push(code) - 1}\u0000`;
  const marked: string[] = [];
  for (const line of lines) {
    if (FENCE.test(line)) inCode = !inCode;
    else if (inCode) marked.push(line === "" ? "" : keep(line));
    else marked.push(line.replace(/(`+)(?!`)([^\n]*?[^`\n])\1(?!`)/g, (_, _ticks, code: string) => keep(code.trim())));
  }
  return stripMarkdown(stripHtml(marked.join("\n")))
    .replace(/```[\w+-]*|`/g, "")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, name: string) => {
      if (name[0] !== "#") return ENTITIES[name.toLowerCase()] ?? whole;
      const code = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return code > 31 && code <= 0x10ffff ? String.fromCodePoint(code) : " ";
    })
    .replace(/\u0000(\d+)\u0000/g, (_, i: string) => kept[Number(i)] ?? "")
    .replace(/\s+/g, " ")
    .trim();
}
