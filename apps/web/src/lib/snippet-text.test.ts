import { describe, expect, it } from "vitest";
import { cleanMarkup } from "./snippet-text";

describe("cleanMarkup (SPEC009 / T10b)", () => {
  it.each([
    ['<p align="center"><img src="a.png" alt="logo"></p> kstuff', "kstuff"],
    ['<p align="center">\n  <img\n    src="a.png"\n    alt="a -> b">\n</p>\nText', "Text"],
    ["### Install\n**Bold** and *it* and _it_ and ~~old~~", "Install Bold and it and it and old"],
    ["a long paragraph ## Usage next", "a long paragraph Usage next"],
    ["See [the guide](https://x.y/a_(b)) now", "See the guide now"],
    ["[![CI](https://img.shields.io/x.svg)](https://github.com/o/r/actions) Loader", "Loader"],
    ["![screenshot](docs/a.png)Menu", "Menu"],
    ["| FW | State |\n|----|:---:|\n| 9.00 | works |", "FW · State 9.00 · works"],
    ["```bash\nsocat -t 99 - TCP:<PS5-IP>:9021 < kstuff.elf\n```", "socat -t 99 - TCP:<PS5-IP>:9021 < kstuff.elf"],
    ["```\n# build **all**\nmake a_b\n```", "# build **all** make a_b"],
    ["Run `cp <source> <dest>` now", "Run cp <source> <dest> now"],
    ["> [!WARNING]\n> Do not update", "Do not update"],
    ["<details><summary>More</summary>Info</details>", "More Info"],
    ["a &amp; b &lt;fw&gt;&nbsp;end &#39;x&#39;", "a & b <fw> end 'x'"],
    ["- one\n* two", "• one • two"],
  ])("cleans %j", (input, output) => {
    expect(cleanMarkup(input)).toBe(output);
  });

  it.each([
    "send <firmware> to <PS5-IP> when a < b and c > d",
    "snake_case ps5_payload __init__ etaHEN_2.0B",
    "copy *.elf and **/*.bin to /data/etaHEN/",
    "cat log | grep error > out.txt",
    'echo "a" > file',
    "cp <source> <dest>",
    "firmware 3.00-12.00, v1.05, 2**10, C:\\ps5\\payloads",
  ])("keeps %j", (text) => {
    expect(cleanMarkup(text)).toBe(text);
  });

  it.each([
    ['Title\n\nnter"> Body', "Title Body"],
    ['Title\n\nsrc="https://a/b.png" width="100" />\nBody', "Title Body"],
    ['Body <a href="https://github.com/o', "Body"],
    ["Body </su", "Body"],
    ["Body [guide](https://exa", "Body guide"],
    ["Body ![img](https://exa", "Body"],
    ["ide](https://example.com/x) and more", "ide and more"],
    ["make install\n```\nThen **run** it", "make install Then run it"],
    ["**Note: cut here", "Note: cut here"],
    ["click Export this game…** in the view", "click Export this game… in the view"],
    ["kept fixed](docs/testing.md#problems) · more", "kept fixed · more"],
    ["### Options\n| a | b |\n```\nrun", "Options a · b run"],
    ["WebKit &rarr; Kernel &bull; x", "WebKit → Kernel • x"],
  ])("handles a chunk cut in the middle: %j", (input, output) => {
    expect(cleanMarkup(input)).toBe(output);
  });

  it("keeps command placeholders named like an element", () => {
    expect(cleanMarkup("nc <address> 9020")).toBe("nc <address> 9020");
    expect(cleanMarkup("press <button> for <option>")).toBe("press <button> for <option>");
    expect(cleanMarkup("<table><tr><td>uno</td></tr></table>").trim()).toBe("uno");
  });

  it("returns nothing for a fragment that is only images", () => {
    expect(cleanMarkup('<p><img src="a.png"></p>\n![b](c.png)')).toBe("");
  });

  it("stays fast on long hostile texts", () => {
    const start = performance.now();
    for (const piece of ["[", "![a](", "<a ", '<a x="', "href='", "**a ", "_a ", "`", "| ", "<!--", "](http:", "<img x=1 "]) {
      cleanMarkup(piece.repeat(Math.ceil(20_000 / piece.length)));
    }
    cleanMarkup(`<a${" ".repeat(20_000)}`);
    expect(performance.now() - start).toBeLessThan(5_000);
  });
});
