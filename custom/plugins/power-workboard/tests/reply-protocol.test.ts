// CUSTOM(assistant-reply-protocol)
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import {
  ASSISTANT_CHAT_AGENT_LABEL,
  DONE_VERBS,
  NEXT_DESCRIPTIONS,
  NEXT_LOOK,
  NEXT_VALUES,
  nextLegend,
  REPLY_ITEM_KIND,
  REPLY_ITEM_VERSION,
  REPLY_KEYS,
  REPLY_PROTOCOL_VERSION,
  EVIDENCE_WORDS,
  normalizeWord,
  parseReplyBlock,
  replyDetails,
  replyItemDataSchema,
  replyRestartsDaemons,
  replyTimelineItems,
  splitReply,
  splitReplyIds,
  YOURS_NONE,
  YOURS_RESTART_DAEMONS,
  yoursRestartsDaemons,
} from "../shared/reply-protocol";
import {
  ASSISTANT_ROLE,
  ASSISTANT_SEED_PROMPT,
  CHAT_INSTRUCTIONS,
  CHAT_RULES,
  LANGUAGE_RULE,
  SCOPED_LANGUAGE_RULE,
  PM_CHAT_SYNC_RULE,
  CHAT_LABEL,
  REPLY_PROTOCOL_RULE,
  SCOPED_CHAT_INSTRUCTIONS,
  SCOPED_REPLY_PROTOCOL_RULE,
  SCOPED_ROLE_BODY,
} from "../server/assistant/chat";
import { WAKE_INSTRUCTIONS } from "../server/workboard";
import { AUTONOMY_PRESETS } from "../shared/autonomy";
import { EVIDENCE_KINDS } from "../shared/assistant"; // CUSTOM(assistant-cards)
import { itemFeedback, optionAnswer } from "../shared/card-answers";
import {
  canOpenPmCard,
  canOpenTaskPanel,
  canOpenTaskReport,
  openPmCard,
  openTaskPanel,
  openTaskReport,
  setScreenOpener,
} from "../client/assistant/nav";

const doc = readFileSync(
  fileURLToPath(
    new URL("../docs/assistant-reply-protocol.md", import.meta.url),
  ),
  "utf8",
);

/** The backticked first word of each list item between `<!-- name -->` markers. */
function docList(name: string): string[] {
  const start = doc.indexOf(`<!-- ${name} -->`);
  const end = doc.indexOf(`<!-- /${name} -->`);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return [...doc.slice(start, end).matchAll(/^- `([^`]+)`/gm)].map(
    (match) => match[1],
  );
}

const fence = (body: string) => "```pwb\n" + body + "\n```";

/** The `- \`value\`: description` lines between `<!-- name -->` markers. */
function docDescriptions(name: string): Record<string, string> {
  const start = doc.indexOf(`<!-- ${name} -->`);
  const end = doc.indexOf(`<!-- /${name} -->`);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return Object.fromEntries(
    [...doc.slice(start, end).matchAll(/^- `([^`]+)`: (.+)$/gm)].map(
      (match) => [match[1], match[2].trim()],
    ),
  );
}

describe("protocol doc", () => {
  it("lists the same verbs and next values as the parser", () => {
    expect(docList("done-verbs")).toEqual([...DONE_VERBS]);
    expect(docList("next-values")).toEqual([...NEXT_VALUES]);
  });

  it("gives the chip legend the same descriptions as the parser", () => {
    expect(docDescriptions("next-values")).toEqual({ ...NEXT_DESCRIPTIONS });
  });

  it("names the parser's version and every key", () => {
    expect(doc).toContain(`Version: **v${REPLY_PROTOCOL_VERSION}**`);
    expect(doc).toContain(`- **v${REPLY_PROTOCOL_VERSION}**`);
    for (const key of REPLY_KEYS) expect(doc).toContain(`\`${key}\``);
  });

  // CUSTOM(assistant-cards)
  it("lists the evidence values of the report schema", () => {
    expect(docList("evidence-values")).toEqual([...EVIDENCE_KINDS]);
    const words = normalizeWord(doc);
    for (const alias of Object.keys(EVIDENCE_WORDS))
      expect(words).toContain(`\`${alias}\``);
  });

  it("is what the assistant's prompt points to", () => {
    expect(ASSISTANT_ROLE).toContain("docs/assistant-reply-protocol.md");
    expect(ASSISTANT_ROLE).toContain("```pwb");
    expect(CHAT_INSTRUCTIONS).toContain("```pwb");
  });

  // CUSTOM(pm-chat-sync): a typed answer and the PM's own call in the chat land on the card.
  it("tells the PM to decide the card in the same turn when the chat decides", () => {
    expect(PM_CHAT_SYNC_RULE).toContain('decidedBy "user"');
    expect(PM_CHAT_SYNC_RULE).toContain('decidedBy "pm"');
    expect(PM_CHAT_SYNC_RULE).toContain("in the same turn");
    expect(PM_CHAT_SYNC_RULE).toContain("by typing in the chat");
    expect(PM_CHAT_SYNC_RULE).toContain("do not decide that card again");
    expect(ASSISTANT_ROLE).toContain(PM_CHAT_SYNC_RULE);
    expect(CHAT_RULES).toContain(PM_CHAT_SYNC_RULE);
    expect(CHAT_INSTRUCTIONS).toContain(PM_CHAT_SYNC_RULE);
  });
});

// CUSTOM(pm-language): which language the PM writes in, and the pwb words that never change.
describe("the PM's language", () => {
  const prompts = {
    ASSISTANT_SEED_PROMPT,
    SCOPED_ROLE_BODY,
    REPLY_PROTOCOL_RULE,
    SCOPED_REPLY_PROTOCOL_RULE,
    CHAT_INSTRUCTIONS,
    SCOPED_CHAT_INSTRUCTIONS,
    WAKE_INSTRUCTIONS,
  };

  it("follows the user, with English for an automatic opening, on the default and scoped paths", () => {
    expect(LANGUAGE_RULE).toContain(
      "a language the user asked for explicitly (in the chat or saved in your memory); else the language of the user's most recent message written by a human; else, in the automatic opening with neither, English",
    );
    for (const source of [
      "examples",
      "automatic messages",
      "[Board] wakes",
      "tool results",
      "the board's titles, column names and labels",
    ])
      expect(LANGUAGE_RULE).toContain(source);
    expect(LANGUAGE_RULE).toContain("the opening line");
    expect(LANGUAGE_RULE).toContain("the free text of the ```pwb block");
    for (const text of [ASSISTANT_ROLE, CHAT_RULES, CHAT_INSTRUCTIONS])
      expect(text).toContain(LANGUAGE_RULE);
    for (const text of [SCOPED_ROLE_BODY, SCOPED_CHAT_INSTRUCTIONS])
      expect(text).toContain(SCOPED_LANGUAGE_RULE);
    // The same language rule on both paths: only the fixed list's tail differs.
    const tail = "the próximo values";
    expect(
      SCOPED_LANGUAGE_RULE.slice(0, SCOPED_LANGUAGE_RULE.indexOf(tail)),
    ).toBe(LANGUAGE_RULE.slice(0, LANGUAGE_RULE.indexOf(tail)));
    expect(ASSISTANT_ROLE).not.toContain("Answer in the user's language");
    expect(WAKE_INSTRUCTIONS).toContain(
      "else the one of their latest message written by a human, else English; this [Board] message, its titles and tool results never set it",
    );
  });

  it("names every pwb key and reserved value as fixed syntax", () => {
    for (const key of REPLY_KEYS) expect(LANGUAGE_RULE).toContain(key);
    expect(LANGUAGE_RULE).toContain(`seu: ${YOURS_NONE}`);
    expect(LANGUAGE_RULE).toContain(`seu: ${YOURS_RESTART_DAEMONS}`);
    expect(SCOPED_LANGUAGE_RULE).toContain(`seu: ${YOURS_NONE}`);
    for (const key of REPLY_KEYS) expect(SCOPED_LANGUAGE_RULE).toContain(key);
  });

  // CUSTOM(scoped-pm): the daemon restart button is the global PM's alone.
  it("reserves seu: reiniciar paseo daemons for the global PM", () => {
    for (const text of [ASSISTANT_ROLE, CHAT_RULES, CHAT_INSTRUCTIONS])
      expect(text).toContain(`seu: ${YOURS_RESTART_DAEMONS}`);
    for (const text of [
      SCOPED_LANGUAGE_RULE,
      SCOPED_ROLE_BODY,
      SCOPED_REPLY_PROTOCOL_RULE,
      SCOPED_CHAT_INSTRUCTIONS,
    ])
      expect(text).not.toContain(YOURS_RESTART_DAEMONS);
    expect(REPLY_PROTOCOL_RULE).toContain(
      "The keys and the words listed for each are fixed syntax; the text in angle brackets follows the user's language",
    );
    for (const verb of DONE_VERBS) expect(REPLY_PROTOCOL_RULE).toContain(verb);
    for (const value of NEXT_VALUES)
      expect(REPLY_PROTOCOL_RULE).toContain(value);
  });

  it("writes its instructions in English, apart from the fixed syntax and the UI's labels", () => {
    const fixed = new Set(
      [
        ...REPLY_KEYS,
        ...DONE_VERBS,
        ...NEXT_VALUES,
        ...Object.keys(EVIDENCE_WORDS),
        ...Object.values(AUTONOMY_PRESETS).map((preset) => preset.label),
        "Decisões", // the PM board's tab
        "Esperando você", // the PM board's column
      ].flatMap((word) => word.split(" ")),
    );
    for (const [name, text] of Object.entries(prompts)) {
      const foreign = (text.match(/[\p{L}]*[^\x00-\x7f][\p{L}]*/gu) ?? [])
        .filter((word) => /\p{L}/u.test(word))
        .filter((word) => !fixed.has(word));
      expect(foreign, name).toEqual([]);
    }
    for (const portuguese of ["reaplicar", "decidir", "aprovar", "testar"])
      expect(ASSISTANT_SEED_PROMPT).not.toContain(portuguese);
  });

  it("parses the same block whatever language its free text is in", () => {
    const shape = (body: string) => {
      const reply = parseReplyBlock(body);
      return {
        verbs: reply.done.map((line) => line.verb),
        taskIds: reply.done.map((line) => line.taskIds),
        evidence: reply.outcomes.map((line) => line.evidence),
        notDone: reply.notDone.length,
        warnings: reply.warnings.length,
        options: reply.question?.options.map((o) => [
          o.id,
          Boolean(o.gains),
          Boolean(o.costs),
        ]),
        recommend: reply.question?.recommend,
        next: reply.next?.value,
        yoursNone: reply.yours?.none,
        restart: yoursRestartsDaemons(reply.yours?.text ?? ""),
        pmCardIds: reply.yours?.pmCardIds,
        extra: reply.extra,
      };
    };
    // A board whose titles are in Portuguese, answered in English and in Portuguese.
    const english = [
      "feito: revisão Abas internas do Workboard [10b1b0d7]",
      'pedido: testado | "inner tabs on the board" | tests/workboard-pages.test.ts',
      "fora: renamed the useBoardTabs hook",
      "aviso: the tabs only show after the app is installed",
      "pergunta: Merge now or wait for CI?",
      "opção: a | Merge now | ganha: ships today | custa: CI may break later",
      "opção: b | Wait for CI | ganha: no risk | custa: about 20 minutes",
      "recomendo: a | only the plugin's tests changed",
      "próximo: você",
      "seu: decide the merge [pm:pm-abc12345]",
    ].join("\n");
    const portuguese = [
      "feito: revisão Abas internas do Workboard [10b1b0d7]",
      'pedido: testado | "abas internas no board" | tests/workboard-pages.test.ts',
      "fora: renomeei o hook useBoardTabs",
      "aviso: as abas só aparecem depois de instalar o app",
      "pergunta: Faço o merge agora ou espero o CI?",
      "opção: a | Merge agora | ganha: entrega hoje | custa: o CI pode quebrar depois",
      "opção: b | Esperar o CI | ganha: nenhum risco | custa: uns 20 minutos",
      "recomendo: a | só testes do plugin mudaram",
      "próximo: você",
      "seu: decidir o merge [pm:pm-abc12345]",
    ].join("\n");
    expect(shape(english)).toEqual(shape(portuguese));
    expect(shape(english)).toMatchObject({
      verbs: ["revisão"],
      evidence: ["tested"],
      options: [
        ["a", true, true],
        ["b", true, true],
      ],
      recommend: "a",
      next: "você",
      yoursNone: false,
      restart: false,
      pmCardIds: ["pm-abc12345"],
      extra: [],
    });
    // The reserved seu values keep their meaning in an English reply.
    const restart = parseReplyBlock(
      `feito: merge Fix the timeline\npróximo: você\nseu: ${YOURS_RESTART_DAEMONS}`,
    );
    expect(yoursRestartsDaemons(restart.yours?.text ?? "")).toBe(true);
    expect(parseReplyBlock("próximo: fim\nseu: nada").yours?.none).toBe(true);
  });
});

// CUSTOM(assistant-cards): protocol v2.
describe("parseReplyBlock v2", () => {
  it("reads the review map", () => {
    const reply = parseReplyBlock(
      [
        'pedido: testado | "abas internas" | tests/pages.test.ts [10b1b0d7]',
        "pedido: Visto | Reports sob pedido | abri o board | nada carregou",
        "pedido: sem prova | retry no 503",
        "pedido: o pedido sem evidência",
        "fora: renomeei o hook [10b1b0d7]",
      ].join("\n"),
    );
    expect(reply.outcomes).toEqual([
      {
        evidence: "tested",
        text: "abas internas",
        detail: "tests/pages.test.ts",
        taskIds: ["10b1b0d7"],
        pmCardIds: [],
      },
      {
        evidence: "seen",
        text: "Reports sob pedido",
        detail: "abri o board | nada carregou",
        taskIds: [],
        pmCardIds: [],
      },
      {
        evidence: "unverified",
        text: "retry no 503",
        detail: "",
        taskIds: [],
        pmCardIds: [],
      },
      {
        evidence: "unverified",
        text: "o pedido sem evidência",
        detail: "",
        taskIds: [],
        pmCardIds: [],
      },
    ]);
    expect(reply.notDone).toEqual([
      {
        kind: "outside",
        text: "renomeei o hook",
        taskIds: ["10b1b0d7"],
        pmCardIds: [],
      },
    ]);
    expect(reply.extra).toEqual([]);
  });

  it("reads a question with options and a recommendation", () => {
    const reply = parseReplyBlock(
      [
        "pergunta: Merge agora ou espero o CI? [10b1b0d7]",
        "opção: a | Merge agora | ganha: entrega hoje | custa: CI pode quebrar",
        "Opcao: b | Esperar o CI | custa: 20 min",
        "opção: c | Só | rótulo | com barras",
        "recomendo: a | só testes mudaram",
        "próximo: você",
        "seu: decidir o merge",
      ].join("\n"),
    );
    expect(reply.question).toEqual({
      text: "Merge agora ou espero o CI?",
      taskIds: ["10b1b0d7"],
      pmCardIds: [],
      options: [
        {
          id: "a",
          label: "Merge agora",
          gains: "entrega hoje",
          costs: "CI pode quebrar",
        },
        { id: "b", label: "Esperar o CI", gains: null, costs: "20 min" },
        {
          id: "c",
          label: "Só | rótulo | com barras",
          gains: null,
          costs: null,
        },
      ],
      recommend: "a",
      why: "só testes mudaram",
    });
    expect(reply.next?.value).toBe("você");
  });

  it("keeps bad options as text and drops a recommendation of no option", () => {
    const reply = parseReplyBlock(
      [
        "opção: a | Um",
        "opção: a | Repetida",
        "opção: sem rótulo",
        "opção: duas palavras | rótulo",
        "recomendo: z | não existe",
      ].join("\n"),
    );
    expect(reply.question).toEqual({
      text: "",
      taskIds: [],
      pmCardIds: [],
      options: [{ id: "a", label: "Um", gains: null, costs: null }],
      recommend: null,
      why: null,
    });
    expect(reply.extra.map((line) => line.text)).toEqual([
      "a | Repetida",
      "sem rótulo",
      "duas palavras | rótulo",
    ]);
  });

  it("keeps a question without options and the last repeated one", () => {
    const reply = parseReplyBlock(
      "pergunta: primeira\npergunta: Qual nome usar?",
    );
    expect(reply.question).toEqual({
      text: "Qual nome usar?",
      taskIds: [],
      pmCardIds: [],
      options: [],
      recommend: null,
      why: null,
    });
  });
});

describe("card answers", () => {
  it("names the question and the option, or the item", () => {
    expect(
      optionAnswer("Merge agora?", { id: "a", label: " Merge agora " }),
    ).toBe('Resposta a "Merge agora?": escolho a (Merge agora).');
    expect(optionAnswer("", { id: "b", label: "Esperar" })).toBe(
      "Escolho b (Esperar).",
    );
    expect(itemFeedback("retry\nno 503", " falta o teste ")).toBe(
      'Sobre "retry no 503": falta o teste',
    );
  });
});

describe("parseReplyBlock", () => {
  it("reads a full block", () => {
    const reply = parseReplyBlock(
      [
        "feito: merge abas internas do Workboard [10b1b0d7]",
        "feito: revisão retomada após o limite [ed28643e]",
        "aviso: abas internas só aparecem depois de instalar o app",
        "bloqueio: CI fora do ar",
        "próximo: revisão",
        "seu: aprovar o merge [10b1b0d7]",
      ].join("\n"),
    );
    expect(reply).toEqual({
      done: [
        {
          verb: "merge",
          text: "abas internas do Workboard",
          taskIds: ["10b1b0d7"],
          pmCardIds: [],
        },
        {
          verb: "revisão",
          text: "retomada após o limite",
          taskIds: ["ed28643e"],
          pmCardIds: [],
        },
      ],
      warnings: [
        {
          text: "abas internas só aparecem depois de instalar o app",
          taskIds: [],
          pmCardIds: [],
        },
      ],
      blockers: [{ text: "CI fora do ar", taskIds: [], pmCardIds: [] }],
      // CUSTOM(factory): a `seu` other than nada reads `próximo` as você (#165).
      next: { value: "você", text: "você" },
      yours: {
        none: false,
        text: "aprovar o merge",
        taskIds: ["10b1b0d7"],
        pmCardIds: [],
      },
      extra: [],
      details: "",
      // CUSTOM(assistant-cards): a v1 block has none of the v2 parts.
      outcomes: [],
      notDone: [],
      question: null,
    });
  });

  it("reads the minimal block", () => {
    const reply = parseReplyBlock("próximo: fim\nseu: nada");
    expect(reply.done).toEqual([]);
    expect(reply.next).toEqual({ value: "fim", text: "fim" });
    expect(reply.yours).toEqual({
      none: true,
      text: "nada",
      taskIds: [],
      pmCardIds: [],
    });
  });

  it("matches keys and words without case or accents", () => {
    const reply = parseReplyBlock(
      "Feito: Revisao do parser\nPROXIMO: voce\nseu: Nada",
    );
    expect(reply.done[0].verb).toBe("revisão");
    expect(reply.next?.value).toBe("você");
    expect(reply.yours?.none).toBe(true);
  });

  it("keeps unknown keys, keyless lines and unknown words as text", () => {
    const reply = parseReplyBlock(
      [
        "seu: nada",
        "humor: ótimo",
        "uma linha solta",
        "feito: dancei a valsa",
        "próximo: talvez",
      ].join("\n"),
    );
    expect(reply.extra).toEqual([
      { key: "humor", text: "ótimo" },
      { key: null, text: "uma linha solta" },
    ]);
    expect(reply.done).toEqual([
      { verb: null, text: "dancei a valsa", taskIds: [], pmCardIds: [] },
    ]);
    expect(reply.next).toEqual({ value: null, text: "talvez" });
    expect(reply.yours?.none).toBe(true);
  });

  it("puts everything after --- into the details", () => {
    const reply = parseReplyBlock(
      "feito: nota x\npróximo: sigo\nseu: nada\n---\n- por quê: y\nseu: isto não é chave",
    );
    expect(reply.details).toBe("- por quê: y\nseu: isto não é chave");
    expect(reply.yours?.text).toBe("nada");
  });

  it("ignores list markers before the key", () => {
    const reply = parseReplyBlock(
      "- feito: merge x [abcdef12]\n* próximo: agente [abcdef12]\n1. seu: nada",
    );
    expect(reply.extra).toEqual([]);
    expect(reply.done[0].verb).toBe("merge");
    expect(reply.next).toEqual({ value: "agente", text: "agente" });
    expect(reply.yours?.none).toBe(true);
  });

  it("treats an empty seu as nada and keeps the last repeated key", () => {
    const reply = parseReplyBlock("próximo: sigo\npróximo: fim\nseu:");
    expect(reply.next?.value).toBe("fim");
    expect(reply.yours).toEqual({
      none: true,
      text: "nada",
      taskIds: [],
      pmCardIds: [],
    });
  });
});

// CUSTOM(pm-board): protocol v3 adds `[pm:<card id>]`.
// CUSTOM(pm-restart-button)
describe("seu: reiniciar paseo daemons", () => {
  it("asks for the restart button with the canonical line and its variants", () => {
    for (const yours of [
      YOURS_RESTART_DAEMONS,
      "Reiniciar paseo daemons [10b1b0d7]",
      "reiniciar o daemon do paseo",
      "reiniciar os daemons do Paseo",
      "reiniciar com kill-paseos-and-daemons.sh",
    ]) {
      const reply = parseReplyBlock(`próximo: você\nseu: ${yours}`);
      expect(replyRestartsDaemons(reply), yours).toBe(true);
    }
  });

  it("draws no button for other seu lines", () => {
    for (const yours of [
      "nada",
      "reiniciar o app",
      "reiniciar o chat",
      "testar o daemon",
      "decidir se reinicia o daemon [pm:pm-abc12345]",
    ]) {
      const reply = parseReplyBlock(`próximo: você\nseu: ${yours}`);
      expect(replyRestartsDaemons(reply), yours).toBe(false);
    }
    expect(replyRestartsDaemons(parseReplyBlock("próximo: fim"))).toBe(false);
    expect(yoursRestartsDaemons("")).toBe(false);
  });

  it("is in the doc and the PM's reply rule", () => {
    const doc = readFileSync(
      fileURLToPath(
        new URL("../docs/assistant-reply-protocol.md", import.meta.url),
      ),
      "utf8",
    );
    expect(doc).toContain(`seu: ${YOURS_RESTART_DAEMONS}`);
    expect(CHAT_RULES).toContain(`seu: ${YOURS_RESTART_DAEMONS}`);
  });
});

describe("parseReplyBlock v3", () => {
  it("reads a PM card id at the end of a line", () => {
    const reply = parseReplyBlock(
      [
        "feito: decidi o merge [pm:pm-abc12345]",
        "pergunta: Publicar agora? [pm:pm-abc12345]",
        "opção: a | Sim",
        "seu: decidir a publicação [pm:pm-abc12345]",
      ].join("\n"),
    );
    expect(reply.done[0]).toEqual({
      verb: null,
      text: "decidi o merge",
      taskIds: [],
      pmCardIds: ["pm-abc12345"],
    });
    expect(reply.question).toMatchObject({
      text: "Publicar agora?",
      taskIds: [],
      pmCardIds: ["pm-abc12345"],
    });
    expect(reply.yours).toEqual({
      none: false,
      text: "decidir a publicação",
      taskIds: [],
      pmCardIds: ["pm-abc12345"],
    });
  });

  it("splits task and PM card ids together, leaving other brackets", () => {
    expect(splitReplyIds("movi X [10b1b0d7] [pm:pm-abc12345]")).toEqual({
      text: "movi X",
      taskIds: ["10b1b0d7"],
      pmCardIds: ["pm-abc12345"],
    });
    expect(splitReplyIds("algo [WIP] [abcdef12] [01234567]")).toEqual({
      text: "algo [WIP]",
      taskIds: ["abcdef12", "01234567"],
      pmCardIds: [],
    });
    expect(splitReplyIds("reseta [2026-11-20]").taskIds).toEqual([]);
    expect(splitReplyIds("merge X [763ec569c]").taskIds).toEqual([]);
    expect(
      splitReplyIds("full [6F1D2C3A-1111-2222-3333-444455556666]").taskIds,
    ).toEqual(["6f1d2c3a-1111-2222-3333-444455556666"]);
    expect(splitReplyIds("curto [abc]")).toEqual({
      text: "curto [abc]",
      taskIds: [],
      pmCardIds: [],
    });
    expect(splitReplyIds("decidir x [PM:PM-ABC12345]").pmCardIds).toEqual([
      "pm-abc12345",
    ]);
    expect(splitReplyIds("decidir x [pm:]").pmCardIds).toEqual([]);
    expect(splitReplyIds("decidir x [pm:com espaço]").pmCardIds).toEqual([]);
    expect(splitReplyIds("reseta [2026-11-20] [pm:pm-1]")).toEqual({
      text: "reseta [2026-11-20]",
      taskIds: [],
      pmCardIds: ["pm-1"],
    });
  });
});

describe("splitReply", () => {
  it("returns null without a block", () => {
    expect(splitReply("Tudo certo.")).toBeNull();
    expect(splitReply("```ts\nconst a = 1;\n```")).toBeNull();
  });

  it("ignores an unclosed block, as while it streams", () => {
    expect(splitReply("Ok.\n\n```pwb\nfeito: nota x\n")).toBeNull();
  });

  it("splits around the last block", () => {
    const text = [
      "Respondendo: sim.",
      "",
      fence("feito: nota primeira\npróximo: sigo\nseu: nada"),
      "",
      fence("feito: merge segunda [abcdef12]\npróximo: fim\nseu: nada"),
      "",
      "Mais contexto.",
    ].join("\n");
    const split = splitReply(text);
    expect(split?.before).toContain("Respondendo: sim.");
    expect(split?.before).toContain("nota primeira");
    expect(split?.reply.done[0]).toEqual({
      verb: "merge",
      text: "segunda",
      taskIds: ["abcdef12"],
      pmCardIds: [],
    });
    expect(split?.after).toBe("Mais contexto.");
    expect(split && replyDetails(split)).toBe("Mais contexto.");
  });

  it("joins the block's details and the text after it", () => {
    const split = splitReply(
      fence("próximo: sigo\nseu: nada\n---\ndetalhe") + "\n\ndepois",
    );
    expect(split && replyDetails(split)).toBe("detalhe\n\ndepois");
  });

  it("parses a malformed block without failing", () => {
    const split = splitReply(fence(":::\n: sem chave\nfeito:\n---"));
    expect(split?.reply.extra).toEqual([
      { key: null, text: ":::" },
      { key: null, text: ": sem chave" },
    ]);
    expect(split?.reply.done).toEqual([
      { verb: null, text: "", taskIds: [], pmCardIds: [] },
    ]);
    expect(split?.reply.next).toBeNull();
    expect(split?.reply.yours).toBeNull();
  });

  it("skips a pwb block quoted inside another code block", () => {
    const quoted = "````md\n" + fence("próximo: fim\nseu: nada") + "\n````";
    expect(splitReply(quoted)).toBeNull();
  });

  it("closes only on a fence that starts a line", () => {
    const split = splitReply(
      fence("feito: nota usei ``` no meio```\npróximo: fim\nseu: nada"),
    );
    expect(split?.reply.next?.value).toBe("fim");
    expect(split?.reply.done[0].text).toBe("usei ``` no meio```");
  });

  it("reads CRLF text and a longer closing fence", () => {
    const split = splitReply("```pwb\r\npróximo: fim\r\nseu: nada\r\n````");
    expect(split?.reply.next?.value).toBe("fim");
    expect(split?.reply.extra).toEqual([]);
  });

  it("accepts an empty block", () => {
    expect(splitReply("```pwb\n```")?.reply.extra).toEqual([]);
  });
});

const assistantLabels = { [ASSISTANT_CHAT_AGENT_LABEL]: "true" };

describe("replyTimelineItems", () => {
  it("keeps the whole reply in one item", () => {
    const text = "Oi.\n\n" + fence("próximo: fim\nseu: nada");
    const items = replyTimelineItems(text, assistantLabels);
    expect(items).toEqual([
      {
        type: "plugin",
        kind: REPLY_ITEM_KIND,
        version: REPLY_ITEM_VERSION,
        data: { text },
      },
    ]);
    expect(replyItemDataSchema.parse(items?.[0].data)).toEqual({ text });
  });

  it("leaves replies without a block alone", () => {
    expect(replyTimelineItems("Sem bloco.", assistantLabels)).toBeUndefined();
  });

  it("leaves other agents' replies alone, and every reply when the host passes no agent", () => {
    const text = "Oi.\n\n" + fence("próximo: fim\nseu: nada");
    expect(replyTimelineItems(text, {})).toBeUndefined();
    expect(
      replyTimelineItems(text, { [ASSISTANT_CHAT_AGENT_LABEL]: "false" }),
    ).toBeUndefined();
    expect(replyTimelineItems(text, undefined)).toBeUndefined();
  });

  it("matches the label the server puts on the chat agent", () => {
    expect(ASSISTANT_CHAT_AGENT_LABEL).toBe(CHAT_LABEL);
  });
});

describe("openTaskReport", () => {
  it("opens the board on its Reports tab, only once the host gave openScreen", () => {
    expect(openTaskReport("abcdef12")).toBe(false);
    const open = vi.fn();
    setScreenOpener(open);
    expect(canOpenTaskReport()).toBe(true);
    expect(openTaskReport("abcdef12")).toBe(true);
    expect(open).toHaveBeenCalledWith({
      screenId: "power-workboard",
      params: { tab: "reports", request: expect.any(String) },
    });
    setScreenOpener(null);
    expect(canOpenTaskReport()).toBe(false);
  });

  // CUSTOM(pm-board): a task link on a decision card opens the ticket in the board's side panel.
  it("opens the board on its board tab with the ticket in the panel", () => {
    expect(openTaskPanel("abcdef12")).toBe(false);
    const open = vi.fn();
    setScreenOpener(open);
    expect(canOpenTaskPanel()).toBe(true);
    expect(openTaskPanel("abcdef12")).toBe(true);
    expect(open).toHaveBeenCalledWith({
      screenId: "power-workboard",
      params: {
        tab: "board",
        request: expect.any(String),
        task: "abcdef12",
      },
    });
    setScreenOpener(null);
    expect(canOpenTaskPanel()).toBe(false);
  });

  // CUSTOM(pm-board): a `[pm:<id>]` opens the Decisões tab on that card.
  it("opens the board on its Decisões tab with a PM card", () => {
    expect(openPmCard("pm-abc12345")).toBe(false);
    const open = vi.fn();
    setScreenOpener(open);
    expect(canOpenPmCard()).toBe(true);
    expect(openPmCard("pm-abc12345")).toBe(true);
    expect(open).toHaveBeenCalledWith({
      screenId: "power-workboard",
      params: { tab: "pm-board", request: expect.any(String) },
    });
    setScreenOpener(null);
    expect(canOpenPmCard()).toBe(false);
  });
});

describe("the próximo chip legend", () => {
  it("lists every value with its chip icon, tone and description", () => {
    const legend = nextLegend("agente");
    expect(legend.map((entry) => entry.value)).toEqual([...NEXT_VALUES]);
    for (const entry of legend) {
      expect(entry.icon).toBe(NEXT_LOOK[entry.value].icon);
      expect(entry.tone).toBe(NEXT_LOOK[entry.value].tone);
      expect(entry.description).toBe(NEXT_DESCRIPTIONS[entry.value]);
    }
  });

  it("highlights only the current value", () => {
    for (const current of NEXT_VALUES) {
      expect(
        nextLegend(current)
          .filter((entry) => entry.current)
          .map((entry) => entry.value),
      ).toEqual([current]);
    }
    expect(nextLegend(null).some((entry) => entry.current)).toBe(false);
  });
});
