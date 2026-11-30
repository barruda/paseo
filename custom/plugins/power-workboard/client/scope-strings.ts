// CUSTOM(scoped-pm): strings of the scoped view and of the Decisões PM filter (en, pt-BR, zh).
import type { PageLocale } from "./paseo-language";

const en = {
  /** "PM DreamMMO · Workboard" */
  header: (name: string) => `${name} · Workboard`,
  loading: "Loading…",
  unknown: (id: string) =>
    `There is no active Project Manager "${id}". Check pms/${id}.yaml in the factory.`,
  pmFilterLabel: "Project Manager",
  pmFilterGlobal: "Project Manager",
  pmFilterAll: "All",
  scopeChip: (name: string) => name,
};
const pt: typeof en = {
  header: (name) => `${name} · Workboard`,
  loading: "Carregando…",
  unknown: (id) =>
    `Não há Project Manager ativo "${id}". Veja pms/${id}.yaml na fábrica.`,
  pmFilterLabel: "Project Manager",
  pmFilterGlobal: "Project Manager",
  pmFilterAll: "Todos",
  scopeChip: (name) => name,
};
const zh: typeof en = {
  header: (name) => `${name} · Workboard`,
  loading: "加载中…",
  unknown: (id) =>
    `没有启用的 Project Manager "${id}"。请检查工厂中的 pms/${id}.yaml。`,
  pmFilterLabel: "Project Manager",
  pmFilterGlobal: "Project Manager",
  pmFilterAll: "全部",
  scopeChip: (name) => name,
};

export type ScopeStrings = typeof en;

export function scopeStrings(locale: PageLocale): ScopeStrings {
  return locale === "pt" ? pt : locale === "zh" ? zh : en;
}
