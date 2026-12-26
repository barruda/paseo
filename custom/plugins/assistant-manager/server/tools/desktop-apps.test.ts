import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listDesktopApps, matchApp, parseDesktopFile, type DesktopApp } from "./desktop-apps";

let dirA: string;
let dirB: string;
let apps: DesktopApp[];

const ENTRY = "[Desktop Entry]\nType=Application\n";

beforeAll(async () => {
  const root = await mkdtemp(path.join(tmpdir(), "am-desktop-apps-"));
  dirA = path.join(root, "a");
  dirB = path.join(root, "b");
  await mkdir(dirA, { recursive: true });
  await mkdir(dirB, { recursive: true });
  // dirA wins over dirB for the same file name.
  await writeFile(
    path.join(dirA, "cafe.desktop"),
    `${ENTRY}Name=Café\nName[pt_BR]=Cafeteira\nGenericName=Bebida quente\nKeywords=cafe;bebida;\n`,
  );
  await writeFile(path.join(dirA, "navegador.desktop"), `${ENTRY}Name=Navegador\n`);
  await writeFile(path.join(dirB, "navegador.desktop"), `${ENTRY}Name=Navegador B\n`);
  await writeFile(path.join(dirA, "relogio.desktop"), `${ENTRY}Name=Relógio de Ponto\n`);
  await writeFile(
    path.join(dirA, "trabalho.desktop"),
    `${ENTRY}Name=Gerenciador de Trabalho Remoto\n`,
  );
  await writeFile(path.join(dirA, "trabalho2.desktop"), `${ENTRY}Name=Ponto de Trabalho Remoto\n`);
  await writeFile(path.join(dirA, "oculto.desktop"), `${ENTRY}Name=Oculto\nNoDisplay=true\n`);
  await writeFile(path.join(dirA, "escondido.desktop"), `${ENTRY}Name=Escondido\nHidden=true\n`);
  await writeFile(path.join(dirA, "link.desktop"), "[Desktop Entry]\nType=Link\nName=Link\n");
  await writeFile(path.join(dirA, "semnome.desktop"), "[Desktop Entry]\nVersion=1.0\n");
  await writeFile(
    path.join(dirA, "semgrupo.desktop"),
    "[Desktop Action Novo]\nName=Grupo Falso\n[Other]\nName=Também Falso\n",
  );
  await writeFile(
    path.join(dirA, "grupo.desktop"),
    `${ENTRY}Name=Grupo Real\n[Desktop Action Novo]\nName=Grupo Falso\n`,
  );
  apps = await listDesktopApps([dirA, dirB]);
});

afterAll(async () => {
  await rm(path.dirname(dirA), { recursive: true, force: true });
});

describe("parseDesktopFile", () => {
  it("reads only the [Desktop Entry] group", () => {
    const entry = parseDesktopFile(
      "[Desktop Action Novo]\nName=Falso\n[Desktop Entry]\nName=Verdadeiro\nName[pt_BR]=Certo\n",
    );
    expect(entry).toMatchObject({ Name: "Verdadeiro", "Name[pt_BR]": "Certo" });
  });

  it("returns null when there is no [Desktop Entry] group", () => {
    expect(parseDesktopFile("[Desktop Action Novo]\nName=Falso\n")).toBeNull();
  });
});

describe("listDesktopApps", () => {
  it("skips NoDisplay, Hidden, other Types, nameless files and groupless files", () => {
    const names = apps.map((app) => app.name);
    expect(names).toContain("Cafeteira");
    expect(names).toContain("Navegador");
    expect(names).not.toContain("Oculto");
    expect(names).not.toContain("Escondido");
    expect(names).not.toContain("Link");
    expect(names.some((name) => name.length === 0)).toBe(false);
    expect(names).not.toContain("Grupo Falso");
  });

  it("prefers Name[pt_BR] as the display name and keeps every localized name", () => {
    const cafe = apps.find((app) => app.fileName === "cafe.desktop");
    expect(cafe?.name).toBe("Cafeteira");
    expect(cafe?.names).toEqual(["Café", "Cafeteira"]);
  });

  it("lets the first directory win for the same file name", () => {
    const navegadores = apps.filter((app) => app.fileName === "navegador.desktop");
    expect(navegadores).toHaveLength(1);
    expect(navegadores[0].name).toBe("Navegador");
  });
});

describe("matchApp", () => {
  it("matches without case or accents", () => {
    expect(matchApp("CAFE", apps).fileName).toBe("cafe.desktop");
    expect(matchApp("cafeteira", apps).fileName).toBe("cafe.desktop");
  });

  it("matches a name prefix", () => {
    expect(matchApp("naveg", apps).fileName).toBe("navegador.desktop");
  });

  it("matches all query words in the name, in any order", () => {
    expect(matchApp("ponto relogio", apps).fileName).toBe("relogio.desktop");
  });

  it("falls back to GenericName and Keywords", () => {
    expect(matchApp("bebida quente", apps).fileName).toBe("cafe.desktop");
  });

  it("throws listing the candidates when two apps tie in the best tier", () => {
    expect(() => matchApp("de trabalho remoto", apps)).toThrow(
      /Vários apps.*Gerenciador de Trabalho Remoto.*Ponto de Trabalho Remoto/,
    );
  });

  it("throws with close names when nothing matches", () => {
    expect(() => matchApp("cafeina", apps)).toThrow(/Parecidos: Cafeteira/);
  });

  it("throws when nothing is even close", () => {
    expect(() => matchApp("zzzzz", apps)).toThrow(/Nenhum app encontrado para "zzzzz"/);
  });

  it("throws on an empty query", () => {
    expect(() => matchApp("   ", apps)).toThrow(/Diga o nome do app/);
  });
});

describe("everyday names and hidden overrides", () => {
  const app = (fileName: string, name: string): DesktopApp => ({
    fileName,
    name,
    names: [name],
    genericName: "",
    keywords: [],
  });

  it("knows the user's word for an installed app, whatever the accents", () => {
    const installed = [
      app("org.gnome.Nautilus.desktop", "Files"),
      app("brave-profile-personal.desktop", "Brave Personal"),
      app("brave-profile-telus.desktop", "Brave telus"),
    ];
    expect(matchApp("Arquivos", installed).name).toBe("Files");
    expect(matchApp("brave", installed).name).toBe("Brave Personal");
    expect(() => matchApp("música", installed)).toThrow("Nenhum app");
  });

  it("does not show an app the user's own folder hides", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "am-apps-"));
    try {
      const [own, system] = [path.join(root, "own"), path.join(root, "system")];
      await mkdir(own);
      await mkdir(system);
      const entry = "[Desktop Entry]\nType=Application\nName=Paseo\n";
      await writeFile(path.join(own, "paseo.desktop"), `${entry}NoDisplay=true\n`);
      await writeFile(path.join(system, "paseo.desktop"), entry);
      expect(await listDesktopApps([own, system])).toEqual([]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
