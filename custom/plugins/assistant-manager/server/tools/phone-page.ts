// What a Chromium browser on the phone shows inside its page. Brave keeps it out of Android's
// accessibility tree, so it is read through the browser's inspection channel, which adb reaches.
// That channel could drive every tab: only the one on screen is read, with one fixed expression,
// and the port is closed right after. Taps still go through the screen and its rules.
// Only tabs of the site in the address bar are looked at, to find the one on screen.
import { z } from "zod";
import type { PhoneElement } from "../phone-policy";

const SOCKET = "localabstract:chrome_devtools_remote";
const TIMEOUT_MS = 4_000;
/** A background tab may never answer. */
const TAB_TIMEOUT_MS = 1_500;
const TABS_MAX = 8;
/** A page may still be loading. */
const TRIES = 7;
const RETRY_MS = 600;

const pageSchema = z.object({
  visible: z.boolean(),
  url: z.string(),
  /** The page's width in its own pixels. */
  width: z.number().positive(),
  loading: z.boolean(),
  title: z.string(),
  /** Its main text, on screen or not. */
  text: z.string(),
  /** Asks to prove that a person is there. */
  robot: z.boolean(),
  /** The search result asked for, now in view. */
  target: z.object({ name: z.string(), x: z.number(), y: z.number() }).nullable(),
  elements: z
    .array(
      z.object({
        role: z.enum(["button", "link", "textbox", "text"]),
        name: z.string(),
        id: z.string(),
        secret: z.boolean(),
        x: z.number(),
        y: z.number(),
      }),
    )
    .max(400),
});
export interface PhonePage {
  url: string;
  width: number;
  title: string;
  text: string;
  robot: boolean;
  target: { name: string; x: number; y: number } | null;
  /** In the page's own pixels, from the top left of what is visible. */
  elements: PhoneElement[];
}
/** The page whose address the browser shows, or null when there is none to read. */
export type ReadPage = (
  adb: (args: string[]) => Promise<string>,
  address: string,
  signal: AbortSignal,
  /** Brings this search result into view, 1 being the first, and returns it as `target`. */
  result?: number,
) => Promise<PhonePage | null>;

/** Runs in the page: what can be seen in it, top to bottom. The only value it takes is a number. */
const COLLECT = `((wanted) => {
  const view = visualViewport, out = [], line = (text) => (text || "").replace(/\\s+/g, " ").trim().slice(0, 160);
  const all = document.body.innerText;
  // Sites also use <article> for small cards, so only a long one is the page's own.
  const longest = [...document.querySelectorAll("article,main,[role=main]")].map((el) => el.innerText).reduce((a, b) => (b.length > a.length ? b : a), "");
  const whole = longest.length > 1500 ? longest : all;
  // Menus come before the title.
  const heading = document.querySelector("h1")?.innerText.trim();
  const text = whole.slice(Math.max(0, heading ? whole.indexOf(heading) : 0));
  const robot = document.body.innerText.length < 1500 && /n.o . um rob|not a robot|are (you )?human|captcha|unusual traffic|tr.fego incomum/i.test(document.body.innerText);
  let target = null;
  if (wanted) {
    const found = ["article[data-testid=result]", ".snippet[data-type=web]", "a:has(h3)", "h2 a[href]"].map((query) => [...document.querySelectorAll(query)].filter((el) => el.getClientRects().length)).find((list) => list.length) || [];
    const box = found[wanted - 1], link = box && (box.matches("a") ? box : box.querySelector("[data-testid=result-title-a]") || box.querySelector("a[href]"));
    if (link) {
      link.scrollIntoView({ block: "center", behavior: "instant" });
      const rect = link.getClientRects()[0];
      target = { name: line(link.innerText || box.innerText), x: rect.left + Math.min(rect.width / 2, 120) - view.offsetLeft, y: rect.top + rect.height / 2 - view.offsetTop };
    }
  }
  const active = "a[href],button,input,textarea,select,[contenteditable=true],[role=button],[role=link],[role=textbox]";
  const add = (el, rect, role, name, id, secret) => {
    const x = rect.left + rect.width / 2 - view.offsetLeft, y = rect.top + rect.height / 2 - view.offsetTop;
    if (out.length >= 400 || rect.width < 2 || rect.height < 2 || x < 0 || y < 0 || x > view.width || y > view.height) return;
    const top = document.elementFromPoint(x + view.offsetLeft, y + view.offsetTop);
    if (!top || !(el.contains(top) || top.contains(el))) return;
    if (name || role === "textbox") out.push({ role, name: line(name), id: line(id), secret, x, y });
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === 3) {
      const parent = node.parentElement;
      if (!node.data.trim() || parent.closest(active + ",script,style,noscript")) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      add(parent, range.getBoundingClientRect(), "text", node.data, "", false);
    } else if (node.matches(active) && !node.parentElement.closest(active)) {
      const type = (node.getAttribute("type") || "").toLowerCase(), tag = node.tagName;
      if (type === "hidden") continue;
      const button = tag === "BUTTON" || tag === "SELECT" || node.getAttribute("role") === "button" ||
        /^(submit|button|image|reset|checkbox|radio|file)$/.test(type);
      const field = !button && (/^(INPUT|TEXTAREA)$/.test(tag) || node.isContentEditable || node.getAttribute("role") === "textbox");
      const label = node.getAttribute("aria-label") || node.placeholder || node.title || node.labels?.[0]?.innerText || "";
      const image = node.querySelector("img[alt]");
      const name = field ? label : line(node.innerText) || label || (button && node.value) || image?.alt || "";
      const id = [field && node.autocomplete, node.name || node.id, type === "submit" && "submit"].filter(Boolean).join(" ");
      add(node, node.getClientRects()[0] || node.getBoundingClientRect(), button ? "button" : field ? "textbox" : "link",
        name, tag === "A" ? "" : id, type === "password");
    }
  }
  return { visible: document.visibilityState === "visible", url: location.href, width: view.width, loading: document.readyState === "loading", title: document.title, text: text.slice(0, 6000), robot, target, elements: out };
})`;

/** The address bar shows accents; the page's address has them percent-encoded. */
function readable(url: string): string {
  try {
    return decodeURI(url);
  } catch {
    return url;
  }
}
const bare = (url: string) =>
  readable(url)
    .replace(/^[a-z]+:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/\/$/, "");

function evaluate(socketUrl: string, result: number): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(socketUrl);
    const timer = setTimeout(() => finish(new Error("A aba não respondeu.")), TAB_TIMEOUT_MS);
    const finish = (error: Error | null, value?: unknown) => {
      clearTimeout(timer);
      socket.close();
      if (error) reject(error);
      else resolve(value);
    };
    socket.addEventListener("error", () => finish(new Error("A aba não abriu.")));
    socket.addEventListener("open", () =>
      socket.send(
        JSON.stringify({
          id: 1,
          method: "Runtime.evaluate",
          params: { expression: `${COLLECT}(${Math.trunc(result)})`, returnByValue: true },
        }),
      ),
    );
    socket.addEventListener("message", ({ data }) =>
      finish(null, JSON.parse(String(data)).result?.result?.value),
    );
  });
}

const tabsSchema = z.array(
  z.object({ type: z.string(), url: z.string(), webSocketDebuggerUrl: z.string().optional() }),
);

const siteOf = (url: string) => bare(url).split(/[/?#]/)[0];

/** The tab on screen, among those of the site in the address bar; the same address goes first. */
async function visiblePage(
  port: number,
  address: string,
  signal: AbortSignal,
  result: number,
): Promise<z.infer<typeof pageSchema> | null> {
  const response = await fetch(`http://127.0.0.1:${port}/json`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
  });
  const shown = bare(address);
  const tabs = tabsSchema
    .parse(await response.json())
    .filter(({ type, url }) => type === "page" && siteOf(url) === siteOf(address))
    .toSorted((a, b) => Number(bare(b.url) === shown) - Number(bare(a.url) === shown))
    .slice(0, TABS_MAX);
  for (const { webSocketDebuggerUrl } of tabs) {
    if (!webSocketDebuggerUrl) continue;
    const local = new URL(webSocketDebuggerUrl);
    local.host = `127.0.0.1:${port}`;
    const page = pageSchema.safeParse(await evaluate(local.href, result).catch(() => null));
    if (page.success && page.data.visible) return page.data;
  }
  return null;
}

export const readPage: ReadPage = async (adb, address, signal, result = 0) => {
  const port = Number((await adb(["forward", "tcp:0", SOCKET])).trim());
  if (!Number.isInteger(port) || port <= 0) return null;
  try {
    let page: z.infer<typeof pageSchema> | null = null;
    for (let attempt = 0; attempt < TRIES; attempt++) {
      signal.throwIfAborted();
      page = await visiblePage(port, address, signal, result).catch(() => null);
      const ready = page && !page.loading && page.elements.length > 0;
      if (page?.robot || (ready && (!result || page?.target))) break;
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
    }
    return page;
  } finally {
    await adb(["forward", "--remove", `tcp:${port}`]).catch(() => "");
  }
};
