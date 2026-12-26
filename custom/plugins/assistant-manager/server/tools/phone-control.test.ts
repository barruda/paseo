import { describe, expect, it } from "vitest";
import type { PaseoApi } from "@getpaseo/client";
import { GuiGate } from "../gui-policy";
import { PhoneLink } from "../phone-link";
import { packageRefusal, pageRefusal, tapNeedsConsent, typingRefused } from "../phone-policy";
import { StopSwitch, type ToolDeps } from "../tooling";
import type { PhonePage } from "./phone-page";
import { findNamed } from "../find-named";
import { addressOf, parseClockAlarm, parseScreen, phoneControl } from "./phone-control";

interface FakeNode {
  text?: string;
  desc?: string;
  id?: string;
  type?: string;
  tap?: boolean;
  secret?: boolean;
  at?: [number, number, number, number];
  on?: boolean;
  inside?: FakeNode[];
}
function node(app: string, fake: FakeNode): string {
  const [left, top, right, bottom] = fake.at ?? [0, 0, 100, 100];
  const start = `<node text="${fake.text ?? ""}" resource-id="${fake.id ? `${app}:id/${fake.id}` : ""}" class="android.widget.${fake.type ?? "TextView"}" package="${app}" content-desc="${fake.desc ?? ""}" clickable="${fake.tap ?? false}" password="${fake.secret ?? false}"${fake.on === undefined ? "" : ` checked="${fake.on}"`} bounds="[${left},${top}][${right},${bottom}]"`;
  return fake.inside
    ? `${start}>${fake.inside.map((child) => node(app, child)).join("")}</node>`
    : `${start} />`;
}
const xml = (app: string, inside: FakeNode[]) =>
  `<?xml version='1.0'?><hierarchy>${node(app, { type: "FrameLayout", at: [0, 0, 1080, 2400], inside })}</hierarchy>UI hierchary dumped to: /dev/tty`;

const CHAT = "org.example.chat";
const chat: FakeNode[] = [
  {
    tap: true,
    type: "LinearLayout",
    at: [0, 100, 1080, 200],
    inside: [{ text: "Mãe &amp; Pai" }, { text: "Oi &gt; tudo bem?" }],
  },
  { type: "EditText", id: "entry", at: [0, 2200, 900, 2300] },
  { type: "ImageButton", desc: "Enviar", tap: true, at: [900, 2200, 1080, 2300] },
];

describe("parseScreen", () => {
  it("names a row by the texts inside it", () => {
    const screen = parseScreen(xml(CHAT, chat));
    expect(screen).toMatchObject({ package: CHAT, width: 1080, height: 2400 });
    const row = screen.elements.find(({ role }) => role === "link");
    expect(row).toMatchObject({ name: "Mãe & Pai · Oi > tudo bem?", x: 540, y: 150 });
  });

  it("never returns what a password field holds", () => {
    const screen = parseScreen(
      xml(CHAT, [{ type: "EditText", text: "hunter2", id: "pw", secret: true }]),
    );
    expect(JSON.stringify(screen)).not.toContain("hunter2");
    expect(typingRefused(screen.elements[0])).toBe(true);
  });

  it("fails on an empty dump", () => {
    expect(() => parseScreen("ERROR: could not get idle state.")).toThrow("Não consegui ler");
  });
});

describe("phone policy", () => {
  it.each([
    "com.nu.production",
    "com.itau",
    "br.com.intermedium",
    "com.google.android.gm",
    "com.android.settings",
    "com.android.systemui",
    "com.google.android.permissioncontroller",
    "com.samsung.android.spay",
    "br.assistente",
    "sh.paseo",
    "x; rm -rf /",
    "",
  ])("refuses %s", (name) => expect(packageRefusal(name)).not.toBeNull());
  it.each([
    "com.spotify.music",
    "com.whatsapp",
    "com.google.android.youtube",
    "org.telegram.messenger",
  ])("leaves %s to the user's consent", (name) => expect(packageRefusal(name)).toBeNull());
  it("asks for a risky name or id", () => {
    const base = { role: "link", secret: false, x: 1, y: 1 } as const;
    expect(tapNeedsConsent({ ...base, name: "Enviar", id: "" }, CHAT)).toBe(true);
    expect(tapNeedsConsent({ ...base, name: "Ícone", id: "btn_send" }, CHAT)).toBe(true);
    expect(
      tapNeedsConsent({ ...base, name: "Limpar", id: "" }, "com.sec.android.app.popupcalculator"),
    ).toBe(false);
    expect(tapNeedsConsent({ ...base, name: "Biblioteca", id: "tab" }, CHAT)).toBe(false);
  });
});

it("findNamed prefers the exact name and refuses to guess between two", () => {
  const names = (item: string) => [item];
  expect(findNamed(["Música Lite", "Música"], "musica", names)).toBe("Música");
  expect(() => findNamed(["Foto 1", "Foto 2"], "foto", names)).toThrow("2 opções");
  expect(() => findNamed(["A"], "z", names)).toThrow("Não achei");
});

function setup(options: {
  screens: string[];
  allow?: boolean;
  locked?: boolean;
  active?: boolean;
  page?: PhonePage;
}) {
  const commands: string[] = [];
  const questions: string[] = [];
  const demands: string[] = [];
  const screens = [...options.screens];
  const link = new PhoneLink();
  link.open(options.active ?? true);
  const gate = new GuiGate();
  const deps: ToolDeps = {
    stop: new StopSwitch(),
    log: () => undefined,
    confirm: gate.confirm(async (action) => {
      questions.push(action);
      return options.allow ?? true;
    }),
    async exec(_file, args) {
      if (args[0] === "devices")
        return "List of devices attached\n1.1.1.1:5555 device model:SM_G9650\n2.2.2.2:5555 device model:SM_A536E\n";
      expect(args.slice(0, 2)).toEqual(["-s", "2.2.2.2:5555"]);
      if (args[2] === "exec-out") return (screens.length > 1 ? screens.shift() : screens[0]) ?? "";
      if (args[3].startsWith("dumpsys")) return `isKeyguardShowing=${options.locked ?? false}`;
      commands.push(args[3]);
      return "";
    },
  };
  // The phone app: it answers whatever is demanded.
  const ended = new AbortController();
  void (async () => {
    while (!ended.signal.aborted) {
      await link.arrived(5);
      const demand = link.current();
      if (!demand) continue;
      demands.push(demand.kind);
      link.reply({
        id: demand.id,
        apps: [
          { label: "Conversas", component: `${CHAT}/.Main` },
          { label: "Brave", component: "com.brave.browser/com.google.android.apps.chrome.Main" },
          { label: "Banco X", component: "com.bancox/.Main" },
          { label: "Mau", component: "a.b/.C'; reboot '" },
        ],
      });
    }
  })();
  const { tools, clockApp } = phoneControl(deps, gate, link, 0, async () => options.page ?? null);
  const run = async (name: string, input: unknown) => {
    const tool = tools.find((entry) => entry.name === name);
    if (!tool) throw new Error(name);
    const result = await tool.execute(tool.input.parse(input), {
      agent: {
        id: "a",
        workspaceId: null,
        parentAgentId: null,
        provider: "test",
        cwd: "/tmp",
        title: null,
        background: false,
        metadata: {},
      },
      paseo: {} as unknown as PaseoApi,
      signal: new AbortController().signal,
    });
    ended.abort();
    return result;
  };
  return { run, commands, questions, demands, clockApp };
}
const act = (phone: ReturnType<typeof setup>, ...steps: unknown[]) =>
  phone.run("am_phone_do", { steps });

describe("am_phone_do", () => {
  it("opens an app, writes and sends, asking for the app once and for the send", async () => {
    const phone = setup({ screens: [xml(CHAT, chat)] });
    const result = await act(
      phone,
      { do: "open", on: "conversas" },
      { do: "type", text: "Olá, já vou! '; reboot" },
      { do: "tap", on: "Enviar" },
    );
    expect(result.isError).not.toBe(true);
    expect(phone.commands).toEqual([
      `am start -n '${CHAT}/.Main'`,
      "input tap 450 2250",
      "input keycombination 113 29",
      "input keyevent 279",
      "input tap 990 2250",
    ]);
    expect(phone.questions).toEqual([
      "Usar o app Conversas no celular",
      `Tocar em "Enviar" no celular (${CHAT})`,
    ]);
    expect(phone.demands).toEqual(["hide", "apps", "copy"]);
  });

  it("touches nothing when the user denies", async () => {
    const phone = setup({ screens: [xml(CHAT, chat)], allow: false });
    expect((await act(phone, { do: "tap", on: "Enviar" })).isError).toBe(true);
    expect(phone.commands).toEqual([]);
  });

  it("touches nothing when the screen changed after the question", async () => {
    const other = xml("com.other.app", chat);
    // Read, read again after the app's question, and once more after the button's.
    const phone = setup({ screens: [xml(CHAT, chat), xml(CHAT, chat), other] });
    const result = await act(phone, { do: "tap", on: "Enviar" });
    expect(result.text).toContain("mudou");
    expect(phone.commands).toEqual([]);
  });

  it("finds an app by its internal name when the model translated the label", async () => {
    const phone = setup({ screens: [xml(CHAT, chat)] });
    expect((await act(phone, { do: "open", on: "example.chat" })).text).toBe(
      "Feito: abri Conversas.",
    );
    const missing = await act(setup({ screens: [xml(CHAT, chat)] }), { do: "open", on: "Xadrez" });
    expect(missing.text).toContain("Há: Conversas, Brave");
  });

  const page = (address: string) =>
    xml("com.brave.browser", [
      { type: "EditText", id: "url_bar", text: address },
      ...chat.slice(0, 1),
    ]);

  it("searches in the browser in one step, with nothing for the shell to run", async () => {
    const phone = setup({ screens: [page("x.org")] });
    const result = await act(phone, { do: "search", text: "d'água $(reboot) & `id`" });
    expect(result).toEqual({ text: "Feito: pesquisei no navegador." });
    expect(phone.questions).toEqual([]);
    expect(phone.commands).toEqual([
      "am start -a android.intent.action.VIEW -d 'https://duckduckgo.com/?q=d%27%C3%A1gua%20%24(reboot)%20%26%20%60id%60' -p com.brave.browser",
    ]);
    expect(addressOf("https://x.org/a'b?c=$d")).toBe("https://x.org/a%27b?c=%24d");
  });

  it("taps a link of the page where it is on the screen", async () => {
    const elements = [
      { role: "link", name: "Reddit · jogos realistas", id: "", secret: false, x: 160, y: 100 },
    ] as const;
    const bars: FakeNode[] = [
      { id: "control_container", at: [0, 88, 1080, 277] },
      { type: "EditText", id: "url_bar", text: "x.org/a", at: [135, 88, 776, 277] },
    ];
    const screens = [xml("com.brave.browser", bars)];
    const shown = {
      url: "https://x.org/a",
      title: "A",
      text: "Todo o texto.",
      robot: false,
      target: null,
      width: 320,
      elements: [...elements],
    };
    const phone = setup({ screens, page: shown });
    expect((await act(phone, { do: "tap", on: "[0]" })).isError).not.toBe(true);
    expect(phone.commands).toEqual(["input tap 540 615"]);
    const long = {
      ...shown.elements[0],
      name: "Como comprar uma casa: tudo o que é preciso saber",
    };
    const headline = setup({ screens, page: { ...shown, elements: [long] } });
    await act(headline, { do: "tap", on: "[0]" });
    expect(headline.questions).toEqual([]);
    const buy = { ...shown.elements[0], name: "Comprar" };
    const shop = setup({ screens, page: { ...shown, elements: [buy] }, allow: false });
    await act(shop, { do: "tap", on: "[0]" });
    expect(shop.questions).toHaveLength(1);
    expect(shop.commands).toEqual([]);

    const target = { name: "Pão de queijo", x: 100, y: 200 };
    const result = setup({ screens, page: { ...shown, target } });
    expect((await act(result, { do: "result", number: 1 })).text).toContain(
      'resultado 1: "Pão de queijo"',
    );
    expect(result.commands).toEqual(["input tap 338 952"]);
    const whole = await setup({ screens, page: shown }).run("am_phone_read", { whole: true });
    expect(whole.text).toContain("Todo o texto.");
    const robot = setup({ screens, page: { ...shown, robot: true } });
    expect((await act(robot, { do: "result", number: 1 })).text).toContain("Só Bruno pode");
    expect(robot.commands).toEqual([]);
    const unread = await setup({ screens }).run("am_phone_read", {});
    expect(unread.text).toContain("Não consegui ler o conteúdo da página");
    const bank = setup({ screens, page: { ...shown, url: "https://www.itau.com.br/" } });
    expect((await act(bank, { do: "tap", on: "[0]" })).isError).toBe(true);
    expect(bank.commands).toEqual([]);
  });

  it("does not open mail, a bank or this network through a search step", async () => {
    for (const text of [
      "https://mail.google.com/",
      "https://www.itau.com.br",
      "https://192.168.0.17:6767",
    ]) {
      const phone = setup({ screens: [page("x.org")] });
      expect((await act(phone, { do: "search", text })).isError).toBe(true);
      expect(phone.commands).toEqual([]);
    }
  });

  it("uses a browser page after asking, unless its address is refused or hidden", async () => {
    const good = setup({ screens: [page("x.org/a")] });
    expect((await act(good, { do: "tap", on: "Mãe" })).isError).not.toBe(true);
    expect(good.questions).toEqual([]);
    const hidden = xml("com.brave.browser", [{ id: "compositor_view_holder" }, ...chat]);
    for (const screen of [page("mail.google.com/mail/u/0"), page("www.nubank.com.br"), hidden]) {
      const phone = setup({ screens: [screen] });
      expect((await act(phone, { do: "tap", on: "Mãe" })).isError).toBe(true);
      expect(phone.commands.filter((command) => command.startsWith("input tap"))).toEqual([]);
    }
    const nudged = setup({ screens: [hidden, page("x.org/a")] });
    expect((await act(nudged, { do: "tap", on: "Mãe" })).isError).not.toBe(true);
    expect(nudged.commands).toEqual(["input swipe 540 1080 540 1320 300", "input tap 540 150"]);
    const bar = { role: "textbox", id: "url_bar", secret: false, x: 1, y: 1 } as const;
    expect(pageRefusal([{ ...bar, name: "Pesquise ou digite" }], true)).toBeNull();
  });

  it("refuses blocked apps, open or on screen, and a component that is not one", async () => {
    const bank = await act(setup({ screens: [xml(CHAT, chat)] }), { do: "open", on: "Banco X" });
    expect(bank.text).toContain("não mexo em apps de banco");
    const evil = setup({ screens: [xml(CHAT, chat)] });
    expect((await act(evil, { do: "open", on: "Mau" })).isError).toBe(true);
    expect(evil.commands).toEqual([]);
    const shown = setup({ screens: [xml("com.bancox", chat)] });
    expect((await shown.run("am_phone_read", {})).text).toContain("não mexo em apps de banco");
  });

  it("refuses a locked phone and a message that did not come from it", async () => {
    const locked = await act(setup({ screens: [""], locked: true }), { do: "key", key: "back" });
    expect(locked.text).toContain("bloqueado");
    const desktop = await act(setup({ screens: [""], active: false }), { do: "key", key: "back" });
    expect(desktop.text).toContain("Só mexo no celular");
  });
});

describe("parseClockAlarm", () => {
  it("reads the raw names of the Clock's switches", () => {
    expect(
      parseClockAlarm("gabi, 10:26 , Todas as segundas, Todas as quartas, Todas as sextas", true),
    ).toEqual({
      raw: "gabi, 10:26 , Todas as segundas, Todas as quartas, Todas as sextas",
      title: "gabi",
      hour: 10,
      minute: 26,
      days: [1, 3, 5],
      date: null,
      on: true,
    });
    expect(parseClockAlarm("Jogar o lixo fora, 15 , sábado, 26 de dezembro", false)).toEqual({
      raw: "Jogar o lixo fora, 15 , sábado, 26 de dezembro",
      title: "Jogar o lixo fora",
      hour: 15,
      minute: 0,
      days: [],
      date: { day: 26, month: 12 },
      on: false,
    });
    expect(
      parseClockAlarm(
        "13:19 , Todas as segundas, Todas as terças, Todas as quartas, Todas as quintas, Todas as sextas",
        true,
      ),
    ).toEqual({
      raw: "13:19 , Todas as segundas, Todas as terças, Todas as quartas, Todas as quintas, Todas as sextas",
      title: "",
      hour: 13,
      minute: 19,
      days: [1, 2, 3, 4, 5],
      date: null,
      on: true,
    });
    expect(parseClockAlarm("Birl!!!! , 16:10 , Todos os domingos, Todos os sábados", true)).toEqual(
      {
        raw: "Birl!!!! , 16:10 , Todos os domingos, Todos os sábados",
        title: "Birl!!!!",
        hour: 16,
        minute: 10,
        days: [0, 6],
        date: null,
        on: true,
      },
    );
    expect(parseClockAlarm("contas, luz e água, 9 , Todas as segundas", true)).toEqual({
      raw: "contas, luz e água, 9 , Todas as segundas",
      title: "contas, luz e água",
      hour: 9,
      minute: 0,
      days: [1],
      date: null,
      on: true,
    });
  });

  it("takes the last number as the time, not one in the text", () => {
    expect(parseClockAlarm("Casa, 12, bloco 3, 9 , Todas as segundas", true)).toMatchObject({
      title: "Casa, 12, bloco 3",
      hour: 9,
    });
  });

  it("is null without a time, and has no days or date when it says neither", () => {
    expect(parseClockAlarm("Alarme sem hora", true)).toBeNull();
    expect(parseClockAlarm("Farmácia, 8:00", true)).toEqual({
      raw: "Farmácia, 8:00",
      title: "Farmácia",
      hour: 8,
      minute: 0,
      days: [],
      date: null,
      on: true,
    });
  });
});

describe("clockApp", () => {
  const CLOCK = "com.sec.android.app.clockpackage";
  /** The first screen is read twice: to see that the Clock opened, and as the first page. */
  const clockPhone = (options: Parameters<typeof setup>[0]) =>
    setup({ ...options, screens: [options.screens[0], ...options.screens] });
  const row = (y: number, raw: string, on: boolean): FakeNode[] => [
    { text: raw.split(",")[0].trim(), tap: true, at: [30, y, 1050, y + 400] },
    { type: "Switch", desc: raw, tap: true, on, at: [860, y + 100, 980, y + 200] },
  ];
  const page = (...rows: FakeNode[][]) => xml(CLOCK, rows.flat());
  const call = {
    signal: new AbortController().signal,
    consent: async () => undefined,
    paseo: {} as never,
  };
  /** The selection screen after a long press: the alarm checked, "Selecionar tudo" too, and Excluir. */
  const selection = (checked: string): FakeNode[] => [
    { text: "1 selecionada", at: [30, 60, 1050, 120] },
    { type: "CheckBox", desc: checked, on: true, at: [40, 300, 120, 380] },
    { type: "CheckBox", desc: "Selecionar tudo", on: true, at: [40, 380, 120, 460] },
    { type: "Button", desc: "Excluir", tap: true, at: [800, 2200, 1000, 2300] },
  ];

  it("lists the alarms once each over overlapping pages, and ends with the back key", async () => {
    const gabi = "gabi, 10:26 , Todas as segundas";
    const lixo = "Lixo, 15 , sábado, 26 de dezembro";
    const birl = "Birl!!!!, 16:10 , Todos os domingos, Todos os sábados";
    const phone = clockPhone({
      screens: [
        page(row(300, gabi, true)),
        page(row(300, gabi, true), row(700, lixo, false)),
        page(row(300, lixo, false), row(700, birl, true)),
      ],
    });
    const alarms = await phone.clockApp.use(call, (clock) => clock.list());
    expect(alarms).toEqual([
      { raw: gabi, title: "gabi", hour: 10, minute: 26, days: [1], date: null, on: true },
      {
        raw: lixo,
        title: "Lixo",
        hour: 15,
        minute: 0,
        days: [],
        date: { day: 26, month: 12 },
        on: false,
      },
      {
        raw: birl,
        title: "Birl!!!!",
        hour: 16,
        minute: 10,
        days: [0, 6],
        date: null,
        on: true,
      },
    ]);
    expect(phone.commands.filter((command) => command.includes("tap"))).toEqual([]);
    expect(phone.commands.at(-1)).toBe("input keyevent 4");
  });

  it("leaves a switch under the bottom bar for the next page", async () => {
    const lixo = "Lixo, 15 , sábado, 26 de dezembro";
    const phone = clockPhone({
      screens: [
        page(row(300, "Um, 9 , Todas as segundas", true), row(2100, lixo, true)),
        page(row(900, lixo, true)),
        page(row(900, lixo, false)),
      ],
    });
    await phone.clockApp.use(call, (clock) => clock.turn(lixo, false));
    expect(phone.commands.filter((command) => command.includes("tap"))).toEqual([
      "input tap 920 1050",
    ]);
  });

  it("lists from the top, and looks for an alarm upwards from there", async () => {
    const phone = clockPhone({ screens: [page(row(300, "Lixo, 15", true))] });
    await phone.clockApp.use(call, async (clock) => {
      await clock.list();
      await expect(clock.turn("Remédio, 8", false)).rejects.toThrow("sumiu");
    });
    expect(phone.commands[0]).toContain("input swipe 300 700 300 1900 120");
    expect(phone.commands.slice(1)).toEqual([
      "input swipe 300 1800 300 500 700",
      "input swipe 300 600 300 1900 700",
      "input keyevent 4",
    ]);
  });

  it("errors when the Clock did not open, and still goes back", async () => {
    const phone = clockPhone({ screens: [xml(CHAT, chat)] });
    await expect(phone.clockApp.use(call, (clock) => clock.list())).rejects.toThrow(
      "O Relógio do celular não abriu.",
    );
    expect(phone.commands.at(-1)).toBe("input keyevent 4");
  });

  it("turns the switch of the alarm it names, and checks that it changed", async () => {
    const phone = clockPhone({
      screens: [page(row(300, "Lixo, 15", true)), page(row(300, "Lixo, 15", false))],
    });
    await phone.clockApp.use(call, (clock) => clock.turn("Lixo, 15", false));
    expect(phone.commands).toContain("input tap 920 450");
    expect(phone.commands.at(-1)).toBe("input keyevent 4");
  });

  it("turns nothing when it is already in the wanted state", async () => {
    const phone = clockPhone({ screens: [page(row(300, "Lixo, 15", false))] });
    await phone.clockApp.use(call, (clock) => clock.turn("Lixo, 15", false));
    expect(phone.commands.filter((command) => command.includes("tap"))).toEqual([]);
    expect(phone.commands.at(-1)).toBe("input keyevent 4");
  });

  it("says when the tap did not change it, or the alarm is not in the list", async () => {
    const stuck = clockPhone({ screens: [page(row(300, "Lixo, 15", true))] });
    await expect(
      stuck.clockApp.use(call, (clock) => clock.turn("Lixo, 15", false)),
    ).rejects.toThrow("Toquei na chave, mas o alarme não mudou.");
    const missing = clockPhone({ screens: [page(row(300, "Lixo, 15", true))] });
    await expect(
      missing.clockApp.use(call, (clock) => clock.turn("Remédio, 8", false)),
    ).rejects.toThrow("O alarme sumiu da lista do Relógio.");
    expect(missing.commands.filter((command) => command.includes("tap"))).toEqual([]);
    expect(missing.commands.at(-1)).toBe("input keyevent 4");
  });

  it("deletes the alarm it names: long press, the one selection, Excluir", async () => {
    const phone = clockPhone({
      screens: [page(row(300, "Lixo, 15", true)), page(selection("Lixo, 15")), page()],
    });
    await phone.clockApp.use(call, (clock) => clock.remove("Lixo, 15"));
    expect(phone.commands).toContain("input swipe 300 450 300 450 900");
    expect(phone.commands).toContain("input tap 900 2250");
    expect(phone.commands.at(-1)).toBe("input keyevent 4");
  });

  it("deletes nothing when the selection is not exactly that alarm", async () => {
    const phone = clockPhone({
      screens: [page(row(300, "Lixo, 15", true)), page(selection("Remédio, 8"))],
    });
    await expect(phone.clockApp.use(call, (clock) => clock.remove("Lixo, 15"))).rejects.toThrow(
      "Não consegui selecionar só esse alarme; não apaguei nada.",
    );
    expect(phone.commands.filter((command) => command.includes("tap"))).toEqual([]);
    expect(phone.commands.at(-1)).toBe("input keyevent 4");
  });

  it("says when the Clock did not delete it", async () => {
    const phone = clockPhone({
      screens: [
        page(row(300, "Lixo, 15", true)),
        page(selection("Lixo, 15")),
        page(row(300, "Lixo, 15", true)),
      ],
    });
    await expect(phone.clockApp.use(call, (clock) => clock.remove("Lixo, 15"))).rejects.toThrow(
      "O Relógio não apagou o alarme.",
    );
    expect(phone.commands.at(-1)).toBe("input keyevent 4");
  });
});
