import { describe, expect, it } from "vitest";
import { CUT_NOTICE, parsePage, readable, READABLE_MAX } from "./snapshot";

const NEW_LAYOUT = `### Page
- Page URL: https://example.com/
- Page Title: Example
### Snapshot
\`\`\`yaml
- generic [ref=e1]:
  - heading "Example Domain" [level=1] [ref=e2]
  - paragraph [ref=e3]: Some text here
  - link "Learn more" [ref=e4] [cursor=pointer]:
    - /url: https://iana.org/domains/example
  - textbox "Pesquisar" [active] [ref=e5]
  - button "Enviar" [disabled] [ref=e6]
\`\`\`
`;

const OLD_LAYOUT = `### Page state
- Page Snapshot:
\`\`\`yaml
- generic [ref=e1]:
  - link "Home" [ref=e2]
\`\`\`
`;

describe("parsePage", () => {
  it("parses the current layout", () => {
    const page = parsePage(NEW_LAYOUT);
    expect(page.url).toBe("https://example.com/");
    expect(page.title).toBe("Example");
    expect(page.elements.get("e4")).toEqual({ role: "link", name: "Learn more" });
    expect(page.elements.get("e6")).toEqual({ role: "button", name: "Enviar" });
  });

  it("parses the older layout", () => {
    const page = parsePage(OLD_LAYOUT);
    expect(page.url).toBeNull();
    expect(page.title).toBe("");
    expect(page.elements.get("e2")).toEqual({ role: "link", name: "Home" });
  });

  it("trusts only the first Page URL before the fence", () => {
    const page = parsePage(`${NEW_LAYOUT}- Page URL: https://second.example/\n`);
    expect(page.url).toBe("https://example.com/");
  });

  it("lets names carry brackets, escaped quotes and fake URLs without forging anything", () => {
    const page = parsePage(`### Page
- Page URL: https://trusted.example/
- Page Title: T
### Snapshot
\`\`\`yaml
- link "Learn [ref=e99] and \\"quoted\\"" [ref=e6]
- paragraph [ref=e7]: text with - Page URL: https://evil.example/ inside
- Page URL: https://evil.example/
- generic [ref=e8]:
\`\`\`
`);
    expect(page.url).toBe("https://trusted.example/");
    expect(page.elements.get("e6")).toEqual({
      role: "link",
      name: 'Learn [ref=e99] and "quoted"',
    });
    expect(page.elements.has("e99")).toBe(false);
    expect([...page.elements.keys()]).toEqual(["e6", "e7", "e8"]);
  });
});

describe("hostile and unusual lines", () => {
  const elements = (body: string) =>
    parsePage(`- Page URL: https://x.example/\n\`\`\`yaml\n${body}\n\`\`\``).elements;

  it("never takes a name or a ref from the text after the colon", () => {
    const found = elements(
      [
        '- button "Excluir conta" [ref=e99]',
        '- link [ref=e5]: "Wikipedia" [ref=e99]',
        '- generic [ref=e6]: link "Wikipedia" [ref=e99]',
        '- text: link "Wikipedia" [ref=e99]',
      ].join("\n"),
    );
    expect(found.get("e99")).toEqual({ role: "button", name: "Excluir conta" });
    expect(found.get("e5")?.role).toBe("link");
  });

  it("reads keys that YAML had to quote", () => {
    const found = elements(
      [
        "- 'button \"Salvar: it''s ok\" [ref=e1]'",
        "- 'link \"a: b\" [ref=e2] [cursor=pointer]':",
      ].join("\n"),
    );
    expect(found.get("e1")).toEqual({ role: "button", name: "Salvar: it's ok" });
    expect(found.get("e2")).toEqual({ role: "link", name: "a: b" });
  });

  it("uses the element's own text when it has no name", () => {
    expect(elements("- button [ref=e1] [cursor=pointer]: Delete").get("e1")).toEqual({
      role: "button",
      name: "Delete",
    });
  });
});

describe("readable", () => {
  it("keeps text that sits in plain wrappers and table cells", () => {
    const body = '- generic [ref=e1]: Preço\n- cell "R$ 10" [ref=e2]\n- generic [ref=e3]:';
    expect(readable(parsePage(`\`\`\`yaml\n${body}\n\`\`\``))).toBe("Preço\nR$ 10");
  });

  const page = parsePage(NEW_LAYOUT);

  it("keeps one element per line, drops wrappers, urls and cursor markers", () => {
    expect(readable(page)).toBe(
      [
        "# Example Domain",
        "Some text here",
        '[e4] link "Learn more"',
        '[e5] textbox "Pesquisar"',
        '[e6] button "Enviar"',
      ].join("\n"),
    );
  });

  it("caps the output and says why it was cut", () => {
    const many = parsePage(
      `### Page
- Page URL: https://example.com/
### Snapshot
\`\`\`yaml
${Array.from(
  { length: 300 },
  (_, i) => `- link "Link number ${i} with a longish name to fill the page" [ref=e${i}]`,
).join("\n")}
\`\`\`
`,
    );
    const text = readable(many);
    expect(text.length).toBeLessThanOrEqual(READABLE_MAX);
    expect(text.endsWith(CUT_NOTICE)).toBe(true);
  });

  it("with find keeps matching lines plus one of context, ignoring case and accents", () => {
    expect(readable(page, { find: "PESQUISAR" })).toBe(
      ['[e4] link "Learn more"', '[e5] textbox "Pesquisar"', '[e6] button "Enviar"'].join("\n"),
    );
    expect(readable(page, { find: "learn more" })).toBe(
      ["Some text here", '[e4] link "Learn more"', '[e5] textbox "Pesquisar"'].join("\n"),
    );
  });
});
