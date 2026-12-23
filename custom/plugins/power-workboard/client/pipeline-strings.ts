// CUSTOM(factory): the Pipelines tab's words in the three languages the plugin speaks.
import type { UserOnlyReason } from "../shared/autonomy";
import { usePaseoLocale, type PageLocale } from "./paseo-language";

export interface PipelineStrings {
  tab: string;
  project: string;
  builtinNote: string;
  start: string;
  gate: string;
  fresh: string;
  role: string;
  worker: string;
  session: string;
  sessionContinue: string;
  sessionFresh: string;
  maxVisits: string;
  procedure: string;
  procedurePrompt: string;
  procedureFile: string;
  gateQuestion: string;
  options: string;
  transitions: string;
  noWorker: string;
  projectManager: string;
  implementFallback: string;
  builtinStages: { deliver: string; end: string; cancel: string };
  selectStage: string;
  tasks: string;
  tasksRunning: string;
  tasksWaiting: string;
  waitingBadge: string;
  noTasks: string;
  openTicket: string;
  loading: string;
  loadFailed: string;
  noProjects: string;
  /** Autonomy comboboxes (ticket 14). `{preset}` is the inherited preset's label. */
  pipelineAutonomy: string;
  projectAutonomy: string;
  inherit: string;
  /** `{reasons}`: the preset's userDecides, joined by "; ". */
  autonomyUser: string;
  breakerOn: string;
  breakerOff: string;
  reasons: Record<UserOnlyReason, string>;
  /** The editor (ticket 14). */
  addStage: string;
  save: string;
  discard: string;
  unsaved: string;
  problems: string;
  stageId: string;
  idInvalid: string;
  idBuiltin: string;
  idTaken: string;
  setStart: string;
  workerAuto: string;
  procedureDefault: string;
  gateOn: string;
  optionId: string;
  optionLabel: string;
  optionTo: string;
  addOption: string;
  remove: string;
  transitionsNone: string;
  transitionsOne: string;
  transitionsMany: string;
  nextStage: string;
  when: string;
  addCondition: string;
  connectTo: string;
  targets: string;
  deleteStage: string;
  confirmDelete: string;
  saving: string;
  /** The stage's agent (not `pm`): model, thinking, delegation. `{value}`/`{source}` fill the Inherit labels. */
  agent: string;
  agentProvider: string;
  agentThinking: string;
  inheritValue: string;
  inheritValueFrom: string;
  inheritHostShort: string;
  sourceHost: string;
  /** Where the global (host) delegation settings are edited. */
  delegationGlobalWhere: string;
  savesToFactory: string;
  sessionHint: string;
  workerHint: string;
  delegationAdvanced: string;
  delegationRunners: { claude: string; paseo: string };
  sourceDefault: string;
  delegation: string;
  delegationNotApplied: string;
  /** The orchestrator's Agent tab: the three delegation choices and its one-line summary. */
  delegationModes: { global: string; off: string; custom: string };
  delegationNotForModel: string;
  delegationRunnerShort: { claude: string; paseo: string };
  sourceOwn: string;
  on: string;
  off: string;
  delegationFields: Record<
    | "enabled"
    | "implementerRunner"
    | "implementerModel"
    | "implementerEffort"
    | "paseoProvider"
    | "paseoModel"
    | "paseoThinkingOptionId"
    | "implementerUnattended"
    | "when"
    | "review"
    | "searchModel"
    | "extraInstructions"
    | "subagentContext"
    | "subagentInstructions"
    | "subagentCacheTtl",
    string
  >;
  pmStageAgent: string;
  resizePanel: string;
  pipelineOwn: string;
  pipelineShared: string;
  customizeFor: string;
  switchTemplate: string;
  factoryDefaultOption: string;
  autonomy: string;
  inheritAutonomy: string;
  autonomySourceTemplate: string;
  autonomySourcePipeline: string;
  autonomySourcePm: string;
  autonomySourceDefault: string;
  templateSettings: string;
  templateConfirm: string;
  applyToAll: string;
  customizeOnly: string;
  projectDefaults: string;
  projectDefaultsRuns: string;
  projectDefaultsShared: string;
  noProjectWorker: string;
  sourcePreset: string;
  inheritNone: string;
  preset: string;
  presetNone: string;
  saveAsPreset: string;
  presetName: string;
  create: string;
  cancel: string;
  defaultsTitle: string;
  defaultsAndPresets: string;
  presetsTitle: string;
  newPreset: string;
  usedByN: string;
  presetDescription: string;
  deletePreset: string;
  deleteBlocked: string;
  applyTo: string;
  clearOverrides: string;
  apply: string;
  workersTitle: string;
  noPresets: string;
  staleDraft: string;
  fieldName: string;
}

const en: PipelineStrings = {
  tab: "Pipelines",
  project: "Project",
  builtinNote: "Built-in pipeline, the factory is off; read only.",
  start: "start",
  gate: "gate",
  fresh: "fresh",
  role: "Role",
  worker: "Worker",
  session: "Agent",
  sessionContinue: "Reuse",
  sessionFresh: "New",
  maxVisits: "Max visits",
  procedure: "Procedure",
  procedurePrompt: "prompt",
  procedureFile: "file",
  gateQuestion: "Gate question",
  options: "Options",
  transitions: "Transitions",
  noWorker: "no worker",
  projectManager: "Project Manager",
  implementFallback: "(as implement)",
  builtinStages: {
    deliver: "Runs the project's delivery.",
    end: "Done with no delivery.",
    cancel: "Cancels the task.",
  },
  selectStage: "Select a stage",
  tasks: "Tasks",
  tasksRunning: "In this stage",
  tasksWaiting: "Waiting for a decision",
  waitingBadge: "waiting",
  noTasks: "No tasks in this stage.",
  openTicket: "Opens the ticket beside the board",
  loading: "Loading pipelines...",
  loadFailed: "Could not load the pipelines.",
  noProjects: "No projects on the board.",
  pipelineAutonomy: "Pipeline autonomy",
  projectAutonomy: "Project autonomy",
  inherit: "Inherit ({preset})",
  autonomyUser: "The user decides: {reasons}.",
  breakerOn: "Breaker: {minutes} min.",
  breakerOff: "Breaker: off.",
  reasons: {
    "critical-merge": "the merge ok of a critical project",
    merge: "the ok for every merge",
    "data-migration": "every migration of live data",
    product: "product decisions",
    irreversible: "actions with no backup and no revert",
  },
  addStage: "Add stage",
  save: "Save",
  discard: "Discard",
  unsaved: "Unsaved changes",
  problems: "{count} problem(s), fix them to save",
  stageId: "Id",
  idInvalid: "Use lowercase letters, digits and dashes.",
  idBuiltin: "That name is a built-in stage.",
  idTaken: "Another stage already uses that id.",
  setStart: "Set as start",
  workerAuto: "auto (by role)",
  procedureDefault: "default",
  gateOn: "Ask the user after this stage",
  optionId: "Option id",
  optionLabel: "Label",
  optionTo: "Leads to",
  addOption: "Add option",
  remove: "Remove",
  transitionsNone: "none",
  transitionsOne: "one next stage",
  transitionsMany: "conditions (the PM chooses)",
  nextStage: "Next stage",
  when: "When",
  addCondition: "Add condition",
  connectTo: "Connect to...",
  targets: "Leads to",
  deleteStage: "Delete stage",
  confirmDelete: "Confirm delete",
  saving: "Saving...",
  agent: "Stage model",
  agentProvider: "Provider",
  agentThinking: "Thinking",
  inheritValue: "Inherit · {value}",
  inheritValueFrom: "{value} (inherit {source})",
  inheritHostShort: "Inherit (global)",
  sourceHost: "global",
  savesToFactory:
    "Factory is active: Save changes {file} and commits it in git.",
  delegationGlobalWhere:
    "Global: Settings → Bruno's Customizations → Delegation (or the caret of the composer's Delegation icon)",
  sessionHint:
    "Reuse: the agent that last ran this role on the task continues. New: a fresh agent.",
  workerHint: "The profile that runs the stage",
  delegationAdvanced: "Advanced",
  delegationRunners: {
    claude: "Claude subagent (light)",
    paseo: "Paseo agent (full)",
  },
  sourceDefault: "factory defaults",
  delegation: "Code delegation",
  delegationNotApplied:
    "Delegation only applies to Claude Opus, Fable and Mythos sessions; this stage's model will not use it.",
  delegationModes: { global: "Use global", off: "Off", custom: "Custom" },
  delegationNotForModel: "Does not apply to this model",
  delegationRunnerShort: { claude: "Claude subagent", paseo: "Paseo" },
  sourceOwn: "this orchestrator",
  on: "on",
  off: "off",
  delegationFields: {
    enabled: "Delegate",
    implementerRunner: "Implementer",
    implementerModel: "Model",
    implementerEffort: "Effort",
    paseoProvider: "Provider",
    paseoModel: "Model",
    paseoThinkingOptionId: "Thinking",
    implementerUnattended: "Implementer runs without permission prompts",
    when: "When",
    review: "Review the implementer's diff",
    searchModel: "Broad searches with",
    extraInstructions: "Instructions for the agent",
    subagentInstructions: "Instructions for the implementer",
    subagentContext: "Implementer's CLAUDE.md files",
    subagentCacheTtl: "Implementer prompt cache",
  },
  pmStageAgent:
    "A pm stage runs in the PM chat: set its agent in pm/worker.md.",
  resizePanel: "Resize the panel",
  pipelineOwn: "Pipeline: {id} · own",
  pipelineShared: "Pipeline: {id} · Template · shared with {others}",
  customizeFor: "Customize for {project}",
  switchTemplate: "Switch template",
  factoryDefaultOption: "Factory default ({id})",
  autonomy: "Autonomy",
  inheritAutonomy: "{preset} (inherit {source})",
  autonomySourceTemplate: "template {id}",
  autonomySourcePipeline: "pipeline {id}",
  autonomySourcePm: "PM",
  autonomySourceDefault: "default",
  templateSettings: "Template settings",
  templateConfirm: "This template is used by {projects}.",
  applyToAll: "Apply to all",
  customizeOnly: "Customize for {project} only",
  projectDefaults: "Project defaults",
  projectDefaultsRuns: "Runs: {worker}",
  projectDefaultsShared: "shared by projects without their own worker",
  noProjectWorker: "No worker runs this project's tasks.",
  sourcePreset: "preset",
  inheritNone: "Not set",
  preset: "Preset",
  presetNone: "None",
  saveAsPreset: "Save as preset…",
  presetName: "Preset name",
  create: "Create",
  cancel: "Cancel",
  defaultsTitle: "Factory defaults",
  defaultsAndPresets: "Factory defaults & presets",
  presetsTitle: "Presets",
  newPreset: "New preset",
  usedByN: "used by {n}",
  presetDescription: "Description",
  deletePreset: "Delete",
  deleteBlocked: "Still used by: {users}",
  applyTo: "Apply to…",
  clearOverrides: "Clear their own overrides",
  apply: "Apply",
  workersTitle: "Workers",
  noPresets: "No presets yet.",
  staleDraft: "This pipeline changed on disk; discard your draft to see it",
  fieldName: "Name",
};

const pt: PipelineStrings = {
  tab: "Pipelines",
  project: "Projeto",
  builtinNote: "Pipeline embutido, a fábrica está desligada; somente leitura.",
  start: "início",
  gate: "gate",
  fresh: "nova",
  role: "Papel",
  worker: "Worker",
  session: "Agente",
  sessionContinue: "Reusar",
  sessionFresh: "Novo",
  maxVisits: "Máx. de visitas",
  procedure: "Procedimento",
  procedurePrompt: "prompt",
  procedureFile: "arquivo",
  gateQuestion: "Pergunta do gate",
  options: "Opções",
  transitions: "Transições",
  noWorker: "sem worker",
  projectManager: "Project Manager",
  implementFallback: "(como implement)",
  builtinStages: {
    deliver: "Executa a entrega do projeto.",
    end: "Concluída, sem entrega.",
    cancel: "Cancela a tarefa.",
  },
  selectStage: "Selecione uma etapa",
  tasks: "Tarefas",
  tasksRunning: "Nesta etapa",
  tasksWaiting: "Aguardando decisão",
  waitingBadge: "aguardando",
  noTasks: "Nenhuma tarefa nesta etapa.",
  openTicket: "Abre o ticket ao lado do quadro",
  loading: "Carregando pipelines...",
  loadFailed: "Não foi possível carregar os pipelines.",
  noProjects: "Nenhum projeto no quadro.",
  pipelineAutonomy: "Autonomia do pipeline",
  projectAutonomy: "Autonomia do projeto",
  inherit: "Herdar ({preset})",
  autonomyUser: "O usuário decide: {reasons}.",
  breakerOn: "Disjuntor: {minutes} min.",
  breakerOff: "Disjuntor: desligado.",
  reasons: {
    "critical-merge": "o ok do merge de projeto crítico",
    merge: "o ok de todo merge",
    "data-migration": "toda migração de dados vivos",
    product: "decisões de produto",
    irreversible: "ações sem backup e sem volta",
  },
  addStage: "Adicionar etapa",
  save: "Salvar",
  discard: "Descartar",
  unsaved: "Alterações não salvas",
  problems: "{count} problema(s), corrija para salvar",
  stageId: "Id",
  idInvalid: "Use letras minúsculas, números e hífens.",
  idBuiltin: "Esse nome é de uma etapa embutida.",
  idTaken: "Outra etapa já usa esse id.",
  setStart: "Definir como início",
  workerAuto: "auto (pelo papel)",
  procedureDefault: "padrão",
  gateOn: "Perguntar ao usuário depois desta etapa",
  optionId: "Id da opção",
  optionLabel: "Rótulo",
  optionTo: "Leva a",
  addOption: "Adicionar opção",
  remove: "Remover",
  transitionsNone: "nenhuma",
  transitionsOne: "uma próxima etapa",
  transitionsMany: "condições (o PM escolhe)",
  nextStage: "Próxima etapa",
  when: "Quando",
  addCondition: "Adicionar condição",
  connectTo: "Conectar a...",
  targets: "Leva a",
  deleteStage: "Excluir etapa",
  confirmDelete: "Confirmar exclusão",
  saving: "Salvando...",
  agent: "Modelo da etapa",
  agentProvider: "Provedor",
  agentThinking: "Raciocínio",
  inheritValue: "Herdar · {value}",
  inheritValueFrom: "{value} (herda {source})",
  inheritHostShort: "Herdar (global)",
  sourceHost: "global",
  savesToFactory: "Factory ativa: salvar altera {file} e faz commit no git.",
  delegationGlobalWhere:
    "Global: Settings → Bruno's Customizations → Delegation (ou a seta do ícone de Delegation no composer)",
  sessionHint:
    "Reusar: continua o agente que rodou esse papel por último na tarefa. Novo: um agente novo.",
  workerHint: "O perfil que roda a etapa",
  delegationAdvanced: "Avançado",
  delegationRunners: {
    claude: "Subagente Claude (leve)",
    paseo: "Agente Paseo (completo)",
  },
  sourceDefault: "padrões da fábrica",
  delegation: "Delegação de código",
  delegationNotApplied:
    "A delegação só vale para sessões Claude Opus, Fable e Mythos; o modelo desta etapa não vai usá-la.",
  delegationModes: {
    global: "Usar global",
    off: "Desligada",
    custom: "Personalizada",
  },
  delegationNotForModel: "Não se aplica a este modelo",
  delegationRunnerShort: { claude: "Subagente Claude", paseo: "Paseo" },
  sourceOwn: "este orquestrador",
  on: "ligado",
  off: "desligado",
  delegationFields: {
    enabled: "Delegar",
    implementerRunner: "Implementador",
    implementerModel: "Modelo",
    implementerEffort: "Esforço",
    paseoProvider: "Provedor",
    paseoModel: "Modelo",
    paseoThinkingOptionId: "Raciocínio",
    implementerUnattended: "O implementador roda sem pedir permissão",
    when: "Quando",
    review: "Revisar o diff do implementador",
    searchModel: "Buscas amplas com",
    extraInstructions: "Instruções para o agente",
    subagentInstructions: "Instruções para o implementador",
    subagentContext: "Arquivos CLAUDE.md do implementador",
    subagentCacheTtl: "Cache de prompt do implementador",
  },
  pmStageAgent:
    "Uma etapa pm roda no chat do PM: configure o agente em pm/worker.md.",
  resizePanel: "Redimensionar o painel",
  pipelineOwn: "Pipeline: {id} · próprio",
  pipelineShared: "Pipeline: {id} · Template · compartilhado com {others}",
  customizeFor: "Personalizar para {project}",
  switchTemplate: "Trocar de template",
  factoryDefaultOption: "Padrão da fábrica ({id})",
  autonomy: "Autonomia",
  inheritAutonomy: "{preset} (herda {source})",
  autonomySourceTemplate: "template {id}",
  autonomySourcePipeline: "pipeline {id}",
  autonomySourcePm: "PM",
  autonomySourceDefault: "padrão",
  templateSettings: "Configurações do template",
  templateConfirm: "Este template é usado por {projects}.",
  applyToAll: "Aplicar a todos",
  customizeOnly: "Personalizar só para {project}",
  projectDefaults: "Padrões do projeto",
  projectDefaultsRuns: "Roda: {worker}",
  projectDefaultsShared: "compartilhado por projetos sem worker próprio",
  noProjectWorker: "Nenhum worker roda as tarefas deste projeto.",
  sourcePreset: "preset",
  inheritNone: "Não definido",
  preset: "Preset",
  presetNone: "Nenhum",
  saveAsPreset: "Salvar como preset…",
  presetName: "Nome do preset",
  create: "Criar",
  cancel: "Cancelar",
  defaultsTitle: "Padrões da fábrica",
  defaultsAndPresets: "Padrões da fábrica e presets",
  presetsTitle: "Presets",
  newPreset: "Novo preset",
  usedByN: "usado por {n}",
  presetDescription: "Descrição",
  deletePreset: "Excluir",
  deleteBlocked: "Ainda usado por: {users}",
  applyTo: "Aplicar a…",
  clearOverrides: "Limpar os ajustes próprios",
  apply: "Aplicar",
  workersTitle: "Workers",
  noPresets: "Nenhum preset ainda.",
  staleDraft: "Este pipeline mudou no disco; descarte seu rascunho para vê-lo",
  fieldName: "Nome",
};

const zh: PipelineStrings = {
  tab: "流水线",
  project: "项目",
  builtinNote: "内置流水线,工厂未启用;只读。",
  start: "起点",
  gate: "关卡",
  fresh: "新会话",
  role: "角色",
  worker: "Worker",
  session: "代理",
  sessionContinue: "复用",
  sessionFresh: "新建",
  maxVisits: "最大访问次数",
  procedure: "流程",
  procedurePrompt: "提示词",
  procedureFile: "文件",
  gateQuestion: "关卡问题",
  options: "选项",
  transitions: "流转",
  noWorker: "无 worker",
  projectManager: "Project Manager",
  implementFallback: "(按 implement)",
  builtinStages: {
    deliver: "执行项目的交付。",
    end: "完成,不交付。",
    cancel: "取消任务。",
  },
  selectStage: "选择一个阶段",
  tasks: "任务",
  tasksRunning: "在此阶段",
  tasksWaiting: "等待决定",
  waitingBadge: "等待",
  noTasks: "此阶段没有任务。",
  openTicket: "在看板旁打开工单",
  loading: "正在加载流水线...",
  loadFailed: "无法加载流水线。",
  noProjects: "看板上没有项目。",
  pipelineAutonomy: "流水线自主度",
  projectAutonomy: "项目自主度",
  inherit: "继承（{preset}）",
  autonomyUser: "由用户决定：{reasons}。",
  breakerOn: "断路器：{minutes} 分钟。",
  breakerOff: "断路器：关闭。",
  reasons: {
    "critical-merge": "关键项目合并前的确认",
    merge: "每次合并前的确认",
    "data-migration": "每次在线数据迁移",
    product: "产品决策",
    irreversible: "没有备份也无法撤回的操作",
  },
  addStage: "添加阶段",
  save: "保存",
  discard: "放弃",
  unsaved: "有未保存的更改",
  problems: "{count} 个问题,修复后才能保存",
  stageId: "ID",
  idInvalid: "请使用小写字母、数字和连字符。",
  idBuiltin: "该名称是内置阶段。",
  idTaken: "已有其他阶段使用该 ID。",
  setStart: "设为起点",
  workerAuto: "自动(按角色)",
  procedureDefault: "默认",
  gateOn: "此阶段后询问用户",
  optionId: "选项 ID",
  optionLabel: "标签",
  optionTo: "前往",
  addOption: "添加选项",
  remove: "移除",
  transitionsNone: "无",
  transitionsOne: "单个下一阶段",
  transitionsMany: "条件(由 PM 选择)",
  nextStage: "下一阶段",
  when: "条件",
  addCondition: "添加条件",
  connectTo: "连接到...",
  targets: "前往",
  deleteStage: "删除阶段",
  confirmDelete: "确认删除",
  saving: "正在保存...",
  agent: "阶段模型",
  agentProvider: "提供方",
  agentThinking: "思考强度",
  inheritValue: "继承 · {value}",
  inheritValueFrom: "{value}（继承{source}）",
  inheritHostShort: "继承（全局）",
  sourceHost: "全局",
  savesToFactory: "Factory 已启用：保存会修改 {file} 并提交到 git。",
  delegationGlobalWhere:
    "全局：Settings → Bruno's Customizations → Delegation（或输入框 Delegation 图标旁的下拉箭头）",
  sessionHint: "复用：该任务上最近运行此角色的代理继续工作。新建：全新的代理。",
  workerHint: "运行该阶段的配置",
  delegationAdvanced: "高级",
  delegationRunners: {
    claude: "Claude 子代理（轻量）",
    paseo: "Paseo 代理（完整）",
  },
  sourceDefault: "工厂默认值",
  delegation: "代码委派",
  delegationNotApplied:
    "委派仅对 Claude Opus、Fable 和 Mythos 会话生效；此阶段的模型不会使用它。",
  delegationModes: { global: "使用全局", off: "关闭", custom: "自定义" },
  delegationNotForModel: "不适用于此模型",
  delegationRunnerShort: { claude: "Claude 子代理", paseo: "Paseo" },
  sourceOwn: "此编排器",
  on: "开",
  off: "关",
  delegationFields: {
    enabled: "委派",
    implementerRunner: "实现者",
    implementerModel: "模型",
    implementerEffort: "强度",
    paseoProvider: "提供方",
    paseoModel: "模型",
    paseoThinkingOptionId: "思考",
    implementerUnattended: "实现者无需权限提示即可运行",
    when: "时机",
    review: "审查实现者的差异",
    searchModel: "大范围搜索使用",
    extraInstructions: "给代理的说明",
    subagentInstructions: "给实现者的说明",
    subagentContext: "实现者的 CLAUDE.md 文件",
    subagentCacheTtl: "实现者提示缓存",
  },
  pmStageAgent: "pm 阶段在 PM 聊天中运行：请在 pm/worker.md 中设置其代理。",
  resizePanel: "调整面板宽度",
  pipelineOwn: "流水线：{id} · 专属",
  pipelineShared: "流水线：{id} · 模板 · 与 {others} 共享",
  customizeFor: "为 {project} 定制",
  switchTemplate: "切换模板",
  factoryDefaultOption: "工厂默认（{id}）",
  autonomy: "自主度",
  inheritAutonomy: "{preset}（继承{source}）",
  autonomySourceTemplate: "模板 {id}",
  autonomySourcePipeline: "流水线 {id}",
  autonomySourcePm: "PM",
  autonomySourceDefault: "默认",
  templateSettings: "模板设置",
  templateConfirm: "此模板被 {projects} 使用。",
  applyToAll: "应用到全部",
  customizeOnly: "仅为 {project} 定制",
  projectDefaults: "项目默认值",
  projectDefaultsRuns: "运行者：{worker}",
  projectDefaultsShared: "由没有专属 worker 的项目共享",
  noProjectWorker: "没有 worker 运行此项目的任务。",
  sourcePreset: "预设",
  inheritNone: "未设置",
  preset: "预设",
  presetNone: "无",
  saveAsPreset: "另存为预设…",
  presetName: "预设名称",
  create: "创建",
  cancel: "取消",
  defaultsTitle: "工厂默认值",
  defaultsAndPresets: "工厂默认值与预设",
  presetsTitle: "预设",
  newPreset: "新建预设",
  usedByN: "被 {n} 处使用",
  presetDescription: "描述",
  deletePreset: "删除",
  deleteBlocked: "仍被使用：{users}",
  applyTo: "应用到…",
  clearOverrides: "清除它们自己的覆盖",
  apply: "应用",
  workersTitle: "Workers",
  noPresets: "还没有预设。",
  staleDraft: "此流水线已在磁盘上更改；放弃草稿以查看",
  fieldName: "名称",
};

export function pipelineStrings(locale: PageLocale): PipelineStrings {
  return locale === "pt" ? pt : locale === "zh" ? zh : en;
}

export function usePipelineStrings(): PipelineStrings {
  return pipelineStrings(usePaseoLocale());
}
