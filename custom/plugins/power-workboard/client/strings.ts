import type { Group, GroupColor } from "../shared/model";

export type Language = "zh" | "en";

const zh = {
  confirmationFailed: "操作未完成，请刷新后重试。",
  clearSearch: "清除搜索",
  conflictCount: "{count} 个冲突",
  mutationPending: "此操作正在提交，请稍后再试。",
  navigationUnavailable:
    "当前界面无法打开 workspace，请从 Paseo 的 workspace 列表打开。",
  groupKeyboardHint: "点击打开分组选项；Alt/Meta+左/右方向键调整顺序。",
  startNeedsWorkspace: "请选择要关联的 workspace。",
  startNeedsDirectory: "请输入 workspace 目录。",
  startNeedsGitProject: "创建 worktree 需要选择 Git 项目。",
  undoMove: "撤销移动",
  // CUSTOM(no-orchestrator-warning)
  noOrchestrator:
    "项目 {project} 没有配置编排器。请在 Orchestrators 标签页中配置一个。",
  noOrchestratorNoProject:
    "没有编排器接收无项目的任务。请在 Orchestrators 标签页中配置一个。",
  undoMoveHint: "在 8 秒内放回移动前的分组；任务变化后不可撤销。",
  undoMoveExpired: "撤销窗口已过期或任务已变化，请刷新后手动调整分组。",
  moveUndone: "任务已放回原分组。",
  locale: "zh-CN",
  orchestrator: "编排器",
  orchestratorAutomatic: "自动（按项目）",
  openAgent: "打开 Agent",
  openAgentHint: "打开这个任务的 Agent 会话",
  agentGone: "这个任务的 Agent 已不存在。",
  openInPanel: "在面板中打开",
  closeMenu: "关闭菜单",
  // CUSTOM(factory): shadow mode's line on the board and in the Orchestrators tab.
  factory: {
    differences: "factory：{mode}，{count} 处差异",
    loading: "factory：{mode}，加载中…",
    invalid: "factory：{mode}，还没有有效的配置",
    errors: "{count} 个错误（保留上一个有效配置）：{first}",
    active: "factory：已启用，版本 {revision}",
    activeNoRevision: "factory：已启用",
    writes: "factory 已启用：这里的修改会写入 factory 的文件并提交（ui: …）。",
  },
  ticketPanel: {
    close: "关闭面板",
    description: "说明",
    emptyDescription: "没有说明。",
    loadingDescription: "正在读取说明…",
    descriptionFailed: "无法读取说明。",
    created: "创建于",
    updated: "更新于",
    summary: "最近回复",
    ticketTab: "工单",
    agentTab: "Agent",
    resize: "调整面板宽度",
  },
  pools: {
    title: "资源池",
    intro:
      "同一资源池中的编排器共享其上限：只有编排器和资源池都有空闲名额时，任务才会开始。内存低于下限时，该资源池的任务都不会开始。",
    add: "新建资源池",
    name: "名称",
    maxConcurrent: "同时运行",
    minFreeRam: "最低空闲内存（%）",
    minFreeRamPlaceholder: "无",
    remove: "移除",
    save: "保存资源池",
    empty: "没有资源池。",
    none: "无资源池",
    label: "资源池",
    poolHint: "与同一资源池中的其他编排器共享其上限。",
    holdPool: "等待中：资源池“{pool}”已满（{running}/{max}）",
    holdRam: "等待内存：空闲 {free}%，资源池“{pool}”需要 {min}%",
    holdSettle:
      "等待内存稳定：资源池“{pool}”刚启动了一个代理，{time} 后再启动下一个",
    holdFolder: "等待中：“{task}”尚未在 {directory} 中交付",
  },
  night: {
    badge: "夜间",
    title: "夜间任务",
    open: "夜间窗口已开启",
    opensAt: "开启于 {time}",
    waiting: "{count} 个等待中",
    from: "从",
    to: "到",
    windowHint:
      "夜间任务只在此时间窗口内开始，不受编排器自身计划影响。结束时间早于开始时间表示跨过午夜。",
    shutdown: "完成后关闭电脑",
    shutdownHint:
      "夜间任务完成（或窗口关闭）且没有其他 agent 在运行时，开始 5 分钟倒计时，然后关闭电脑。可在此处或看板上取消。",
    command: "关机命令",
    commandPlaceholder: "systemctl poweroff",
    save: "保存",
    log: "最近记录",
    poweringOff: "将在 {time} 后关闭这台电脑",
    cancel: "取消",
  },
  panel: {
    title: "编排器",
    boardTab: "看板",
    intro:
      "每个编排器从 Ready to start 取任务：指定给它的任务，以及它所属项目中未指定的任务。项目自己的编排器优先于“所有项目”的编排器。",
    create: "新建编排器",
    newName: "编排器",
    empty: "还没有编排器。新建一个后，Ready to start 的任务才会自动开始。",
    open: "打开",
    gone: "这个编排器已删除。",
    closeTab: "关闭",
    run: "立即运行",
    runHint: "立即开始一轮：最多取一批任务",
    stop: "停止",
    stopHint: "停止这一轮：不再开始新任务，运行中的 Agent 继续",
    save: "保存",
    delete: "删除编排器",
    deleteConfirm:
      "删除“{name}”？指定给它的任务会改为自动。运行中的 Agent 不受影响。",
    name: "名称",
    project: "项目",
    projectHint: "所有项目：接收没有自己编排器的项目中未指定的任务。",
    schedule: "计划",
    scheduleKinds: {
      automatic: "自动",
      window: "时间窗口",
      daily: "每天定时",
      manual: "手动",
    },
    scheduleHints: {
      automatic:
        "始终开启：任务移到“待开始”后，只要有空闲名额就立即开始，不限时段。",
      window:
        "仅在所选日期的这段时间内自动领取任务；结束早于开始表示跨越午夜。",
      daily: "每到一个时间点，从“待开始”领取一批任务，然后等待下一个时间点。",
      manual:
        "不会自动领取任务：任务留在“待开始”，直到你点击“立即运行”，届时领取当时已有的任务。",
    },
    scheduleManual: "手动",
    enabled: "已启用",
    disabled: "已停用",
    // CUSTOM(resource-pools)
    projectFirst: "项目的第一个编排器：接收未指定编排器的任务",
    projectOther: "只接收指定给它的任务；未指定的任务交给项目的第一个编排器",
    firstDisabled:
      "已停用，但 {project} 有 {count} 个任务在等待它：该项目的其他编排器不会接收这些任务。启用它，或把另一个编排器移到它上面。",
    moveUp: "上移",
    moveDown: "下移",
    daysLabel: "日期",
    days: ["日", "一", "二", "三", "四", "五", "六"],
    everyDay: "每天",
    at: "于",
    from: "开始",
    to: "结束",
    times: "时间（HH:MM，逗号分隔）",
    maxConcurrent: "同时运行",
    batchSize: "每轮任务数",
    maxCheckpoints: "每个任务的检查点数", // CUSTOM(task-checkpoints)
    maxCheckpointsHint: "长任务自动恢复多少次后转到“需要你”",
    atCheckpoint: "个在检查点",
    atCheckpointStat: "检查点",
    agent: "Agent",
    agentHint: "提供方/模型、模式、思考强度",
    // CUSTOM(bulk-orchestrator-agent)
    select: "选择",
    selected: "{count} 个已选择",
    selectAll: "全选",
    clearSelection: "清除选择",
    changeAgent: "更改 Agent",
    changeAgentTitle: "更改 {count} 个编排器的 Agent",
    changeAgentHint: "以第一个所选编排器的设置为起点",
    apply: "应用",
    provider: "提供方/模型",
    mode: "模式",
    thinking: "思考强度",
    workspace: "Workspace",
    worktree: "每个任务用 worktree（默认）",
    folder: "直接使用项目文件夹（不用 worktree）",
    worktreeHint:
      "Git 项目的每个任务有自己的 worktree，可以同时运行多个；非 Git 项目始终直接使用项目文件夹。",
    folderHint:
      "任务在这个项目文件夹里一次运行一个，并直接提交到该文件夹当前的分支。不会新建 worktree。",
    folderConcurrency: "文件夹模式一次只运行一个任务，上限固定为 1。",
    instructions: "指令",
    instructionsPlaceholder: "加在每个任务提示前面",
    running: "运行中",
    waiting: "等待",
    active: "进行中",
    next: "下次",
    runningNow: "正在运行",
    nothingRunning: "没有运行中的任务。",
    log: "日志",
    logEmpty: "还没有记录。",
    idle: "空闲",
    nextRun: "下次运行 {time}",
    enableHint: "停用后不再取任何任务；运行中的 Agent 继续",
    disabledRunHint: "编排器已停用：请先启用才能运行",
    unsaved: "有未保存的更改",
    subTabs: {
      overview: "概览",
      general: "常规",
      schedule: "计划",
      agent: "Agent",
      prompts: "提示词",
    },
    sections: {
      identity: "基本信息",
      scheduleWhen: "何时运行",
      scheduleHow: "每次取多少",
      agent: "Agent",
      skillsMemory: "技能与记忆",
      instructions: "指令",
      systemPrompt: "系统提示词",
    },
    dangerZone: "危险操作",
    dangerHint: "删除后无法恢复。运行中的 Agent 不受影响。",
    statNext: "下次运行",
    statState: "状态",
  },
  refine: "完善",
  refineOpen: "打开会话",
  refineHint: "与 Agent 聊天运行规格阶段；用 /write-ticket 把规格写入工单",
  refinementStatus: {
    chatting: "完善中 · 在会话里用 /write-ticket 结束",
    writing: "正在撰写工单…",
    written: "工单已写好 · 移到 Ready to start 开始",
    failed: "工单撰写失败",
  },
  orchestrationStatus: {
    starting: "启动中",
    running: "运行中",
    finished: "已完成",
    failed: "失败",
    queued: "等待编排器继续",
    waiting: "检查点后等待", // CUSTOM(task-checkpoints)
  },
  finish: {
    labels: { commit: "提交", pr: "PR 描述", merge: "合并到项目" },
    hints: {
      commit: "提交 worktree 里所有未提交的改动（自动生成提交信息）",
      pr: "让任务的 Agent 写一份 PR 描述，不会创建 PR",
      merge: "提交剩余改动，并把分支合并到项目的主分支",
    },
    running: {
      commit: "正在提交…",
      pr: "Agent 正在撰写 PR 描述…",
      merge: "正在合并…",
    },
    committed: "已提交",
    merged: "已合并到项目",
    copy: "复制描述",
    copied: "PR 描述已复制。",
    copyFailed: "无法复制。",
  },
  // CUSTOM(usage-limit)
  limit: { paused: "因用量限制暂停", until: "至" },
  // CUSTOM(task-checkpoints)
  checkpoint: {
    word: "检查点",
    until: "等待至",
    nextPass: "下次运行时继续",
    details: "进度与检查点记录",
    progress: "进度",
    log: "检查点记录",
    entry: "检查点 {n}：{text}",
    noItems: "Agent 还没有汇报清单。",
  },
  review: {
    title: "等待验收",
    noSummary: "Agent 没有留下总结。打开 workspace 查看它做了什么。",
    more: "展开",
    less: "收起",
    done: "完成",
    doneHint: "接受结果，把任务移到 Done",
    continue: "继续任务",
    continueHint: "把任务退回 Ready to start，并把反馈交给同一个 Agent",
    feedback: "还需要做什么？（可选）",
    send: "退回并继续",
    cancel: "取消",
    queued: "反馈已排队；编排器下次运行时交给 Agent。",
    options: "一键回答",
    recommended: "推荐",
    why: "原因",
  },
  title: "Workboard",
  addTask: "新建任务",
  search: "搜索任务或项目",
  allProjects: "全部项目",
  unassigned: "未分配",
  attention: "只看需关注",
  filters: "筛选",
  allStates: "全部状态",
  agentFilter: "Agent 状态",
  requestFilter: "PR / MR 状态",
  filterSummary: "{count} / {total} 个任务 · {filters} 项筛选",
  filterSaveFailed: "筛选已生效，但无法记住条件。请检查客户端存储权限。",
  clearFilters: "清除筛选",
  requestFilters: {
    all: "全部状态",
    none: "未关联",
    open: "开放",
    draft: "草稿",
    merged: "已合并",
    closed: "已关闭",
    unknown: "状态未知",
    "checks-failed": "CI 失败",
    "changes-requested": "需要修改",
    unavailable: "暂不可用",
  },
  quickCreate: "输入标题，Enter 创建",
  quickCreateHint: "仅创建草稿；开始工作时再绑定 workspace。",
  quickCreated: "草稿已创建，可继续输入下一项。",
  quickCreatedHidden: "草稿已创建，当前筛选条件将其隐藏。",
  taskCreated: "草稿已创建。",
  taskUpdated: "任务已更新。",
  taskUpdatedHidden: "任务已更新，当前筛选条件将其隐藏。",
  quickCreateFailed: "未能创建，标题已保留，请重试。",
  attentionReason: "需关注原因",
  attentionActivity: {
    waiting: "Agent 等待输入或权限批准",
    error: "Agent 报错，请打开 workspace 查看",
    attention: "Agent 有未读回复",
  },
  openWorkspace: "打开 workspace",
  pinAutomatic: "Paseo 侧边栏：由 Workboard 自动置顶。离开进行中分组后取消。",
  pinManual: "Paseo 侧边栏：已有或手动置顶，Workboard 不会自动取消。",
  archive: "归档列表",
  showArchived: "显示已归档",
  archivedLimit: "显示数量",
  archivedLimits: {
    "10": "最近 10 个",
    "20": "最近 20 个",
    "50": "最近 50 个",
    all: "全部",
  },
  archivedBadge: "已归档",
  settings: "设置",
  redeployPaseo: "构建并重新部署 Paseo",
  redeployPaseoConfirm:
    "如果已安装的版本落后于已提交的源码，将先构建并安装 Paseo，然后重启守护进程和 Paseo 窗口。所有正在运行的智能体都会停止。",
  redeployPaseoFailed: "无法启动重新部署。",
  dismiss: "关闭",
  refresh: "刷新",
  save: "保存",
  cancel: "取消",
  working: "正在处理…",
  edit: "编辑",
  notes: "说明",
  details: "展开详情",
  dragTask: "拖动任务到其它阶段",
  dragGroup: "拖动调整分组顺序",
  groupOptions: "分组选项",
  groupLocator: "定位分组",
  collapseColumn: "折叠列",
  expandColumn: "展开列",
  moveCardUp: "上移任务",
  moveCardDown: "下移任务",
  cardOrderHint:
    "在本列排序；可用 Alt+上/下方向键。筛选时只移动当前任务，其它任务相对顺序保持。",
  resetCardOrder: "恢复活动排序",
  dropToReorder: "在本列调整任务顺序",
  moveGroupLeft: "向左移动",
  moveGroupRight: "向右移动",
  fitColumns: "列宽适应窗口",
  resizeColumn: "调整列宽",
  resizeHint: "拖动调整宽度，双击恢复默认；方向键调整，Home 恢复默认。",
  resetColumnWidth: "恢复默认列宽",
  dropToGroup: "移至：{group} · Esc 取消",
  dropToStart: "移至：{group} · 松手后选择 workspace",
  dropHere: "松手移入此分组",
  dragCancelHint: "Esc 取消",
  groupDragHint: "松手保存分组顺序 · Esc 取消",
  dragChanged: "任务已发生变化，本次拖动已取消。",
  layoutSaveFailed: "无法记住列布局，本次调整仍生效。请检查客户端存储权限。",
  layoutSaved: "分组顺序已保存",
  hideDetails: "收起详情",
  changeRequestStates: {
    open: "开放",
    draft: "草稿",
    merged: "已合并",
    closed: "已关闭",
    unknown: "状态未知",
  },
  checks: { pending: "CI 进行中", success: "CI 通过", failure: "CI 失败" },
  reviews: {
    approved: "评审通过",
    changes_requested: "需要修改",
    pending: "待评审",
  },
  changeRequestUnavailable: "暂时无法获取 MR / PR",
  openChangeRequestError: "无法打开 MR / PR 链接",
  start: "开始工作",
  startHint: "选择项目并创建或关联 workspace。",
  status: "状态",
  create: "创建草稿",
  update: "保存修改",
  titleField: "标题",
  description: "说明（可选）",
  // CUSTOM(workboard-images)
  pasteImageHint: "可直接粘贴图片。",
  taskModal: {
    insert: "插入",
    insertImage: "图片…",
    insertChecklist: "待办项",
    insertCriteria: "验收标准",
    insertOutOfScope: "不做的事",
    criteriaHeading: "验收标准",
    outOfScopeHeading: "不在范围内",
    project: "项目",
    orchestrator: "编排器",
    createIn: "放入",
    saveHint: "Ctrl+Enter 保存",
    when: "何时开始",
    whenReady: "不排程",
    whenNight: "夜间",
    whenAt: "指定时间",
    atHint: "本地时间，格式 YYYY-MM-DD HH:MM。",
    atInvalid: "时间格式无效。",
    atPast: "时间已过去。",
    goesToScheduled: "将放入“已排程”列",
  },
  uploadingImage: "正在上传图片…",
  imageTooLarge: "图片超过 10 MB。",
  imageUploadFailed: "图片上传失败：",
  removeImage: "移除图片",
  imageMissing: "图片不可用",
  resumeBinding: "继续上次创建或绑定操作，复用同一个 workspace。",
  selectProject: "选择项目",
  newWorkspace: "新建 workspace",
  existingWorkspace: "关联已有 workspace",
  chooseWorkspace: "选择 workspace",
  chooseSource: "选择创建方式",
  directory: "目录",
  worktree: "Git worktree",
  worktreeName: "worktree 名称（可选）",
  noWorkspace: "草稿 · 未创建 workspace",
  noConversation: "尚无对话",
  unknownConversation: "对话时间待核实",
  conversationAtLeast: "不早于 {date}",
  conversationAtMost: "不晚于 {date}",
  expires: "将于 {date} 归档",
  overdue: "已到期，等待检查",
  syncing: "同步中",
  retry: "重试",
  connected: "已连接",
  disconnected: "数据未刷新，写入已暂停",
  loading: "正在载入任务…",
  loadError: "无法读取看板",
  empty: "这里还没有任务",
  emptyFiltered: "没有符合筛选条件的任务",
  conflict: "标签冲突",
  conflictSummary: "{count} 个任务存在标签冲突",
  conflictHint: "为以下任务选择一个分组，修复多个状态标签。",
  resolveConflict: "选择分组",
  archived: "归档记录",
  back: "返回看板",
  // CUSTOM(delete-task)
  deleteTask: "删除任务",
  deleteTaskConfirm: "删除任务 {name}？此操作无法撤销。",
  archiveDraft: "归档草稿",
  archiveTask: "归档任务", // CUSTOM(archive-task)
  archiveDraftConfirm:
    "归档草稿“{name}”？归档后将移出看板，可在归档页放回原分组。",
  autoArchive: "自动归档",
  autoArchiveMigrationPaused:
    "升级时补建了已废弃分组，其标签可能匹配已有 workspace。自动归档已关闭，请核对到期任务后重新开启；存在到期任务时会先要求确认。",
  archiveAfterDays: "自动归档等待天数",
  archiveAfterDaysHint:
    "输入 0–365 的整数，保存后生效；0 表示任务一进入已完成或已废弃就归档。",
  archiveAfterDaysInvalid: "请输入 0–365 的整数。",
  defaultDraftGroupSetting: "新草稿默认分组",
  defaultStartGroupSetting: "未标记 workspace 默认分组",
  defaultStartWorkGroupSetting: "开始工作默认分组（进行中）",
  defaultByKind: "自动（按分组类型）",
  detachDraft: "还原合并草稿",
  detachDraftConfirm:
    "将“{name}”还原为独立草稿，并从此任务备注中移除合并时追加的内容？",
  autoArchiveHintNow:
    "任务一进入已完成或已废弃，且安全检查通过，就自动归档 workspace。",
  groupTypeHintsNow: {
    done: "开启自动归档后，安全检查通过就立即归档 workspace。",
    canceled:
      "开启自动归档后，安全检查通过就立即归档 workspace；草稿可手动归档。",
  },
  autoArchiveHint: "完成或废弃且最后对话超过 {days} 天后，自动归档 workspace。",
  enableAutoArchive: "开启自动归档",
  enableAutoArchiveConfirm:
    "当前有 {count} 个任务已到期。开启后会在安全检查通过时自动归档对应 workspace，可能停止 Agent 和 terminal，并移除托管 worktree。",
  enable: "开启",
  pinInProgressWorkspaces: "进行中任务在 Paseo 侧边栏自动置顶",
  pinInProgressHint:
    "按“进行中”分组判断；离开该分组时仅取消插件添加的置顶，保留你手动置顶的 workspace。",
  settingsTitle: "设置",
  generalSettings: "通用",
  tmpCleanupTitle: "临时文件夹清理",
  tmpCleanupPath: "路径",
  tmpCleanupPathHint:
    "每次清理只删除该文件夹第一层的条目；文件夹本身不会删除。",
  tmpCleanupHours: "保留小时数",
  tmpCleanupHoursHint:
    "超过该小时数没有改动的内容会被删除，每小时最多清理一次。",
  tmpCleanupInvalid: "请输入 1 到 8760 之间的整数。",
  groups: "分组",
  addGroup: "新增分组",
  editGroup: "编辑分组",
  deleteGroup: "删除分组",
  deleteGroupConfirm: "删除分组“{name}”？此操作无法撤销。",
  groupName: "分组名称",
  groupType: "分组类型",
  groupLabel: "Workspace 标签",
  groupLabelPlaceholder: "留空使用 task:分组名称",
  groupColor: "分组颜色",
  groupColorHint: "仅用于看板显示，不改变任务规则或 workspace 标签。",
  groupColors: {
    gray: "灰色",
    blue: "蓝色",
    cyan: "青色",
    teal: "蓝绿色",
    green: "绿色",
    amber: "琥珀色",
    orange: "橙色",
    violet: "紫色",
    pink: "粉色",
    red: "红色",
  } satisfies Record<GroupColor, string>,
  groupsHint:
    "保存或删除分组立即生效，删除前移走任务并更改默认落点。至少各保留一个待归类、待开始和已废弃类型分组。",
  groupSaveFailed: "保存失败，输入已保留。请查看错误提示后重试。",
  groupTypeHints: {
    inbox:
      "未配置默认落点时，首个待归类组接收未标记 workspace；导入不会写入标签。",
    todo: "接收 Todo 草稿；创建草稿不会创建 workspace 或会话。",
    scheduled:
      "夜间任务和定时任务在这里等待：夜间任务在夜间时段开始，定时任务到时间后移到 Ready to start。",
    ready: "已完善、可以开始的草稿；编排器从这里取任务。",
    "in-progress":
      "仅在开启“进行中任务在 Paseo 侧边栏自动置顶”时自动置顶；离开分组时仅取消插件添加的置顶。",
    review: "等待人工验收；Agent 结束不会把任务自动标为完成。",
    done: "开启自动归档后，最后对话超过 {days} 天且安全检查通过才归档 workspace。",
    canceled:
      "开启自动归档后，最后对话超过 {days} 天且安全检查通过才归档 workspace；草稿可手动归档。",
  },
  groupTasks: "{count} 个任务",
  defaultGroup: "默认接收草稿",
  defaultWorkspaceGroup: "默认接收未标记 workspace",
  groupNotEmpty: "请先移走任务，再删除分组或修改草稿分组类型。",
  groupDeleteNotEmpty: "分组内还有任务，移走后可删除。",
  groupNeedsTodo: "至少保留一个待开始类型分组。",
  groupNeedsInbox: "至少保留一个待归类类型分组。",
  groupNeedsCanceled: "至少保留一个已废弃类型分组，以便归档草稿。",
  groupDefaultInUse: "此分组是默认落点，请先在设置中更改对应默认分组。",
  groupLabelDuplicate: "每个分组必须使用不同的标签。",
  groupInvalid: "请填写有效的分组名称和标签。",
  noStartGroup: "请先在设置中添加一个进行中类型的分组。",
  duePreview: "按当前映射，有 {count} 个已到期任务会在下次检查时处理。",
  mappingPreview: "修改映射会影响 {count} 个已绑定任务。",
  activity: {
    idle: "空闲",
    running: "进行中",
    waiting: "等待输入",
    attention: "需要关注",
    error: "出错",
  },
  stages: {
    inbox: "待归类",
    todo: "待开始",
    scheduled: "已排程",
    ready: "可以开始",
    "in-progress": "进行中",
    review: "待验收",
    done: "已完成",
    canceled: "已废弃",
  },
  issues: {
    "package-not-found": "没有该包。",
    "package-project-not-found": "没有该项目。",
    "package-task-not-found": "没有该工单。",
    "package-tasks-missing": "部分选中的工单不存在。",
    "package-project-mismatch": "包属于单个项目；部分工单属于其他项目。",
    "package-closed": "该包已关闭。",
    "package-not-empty": "删除前请先清空包。",
    "package-tier-needs-package": "只有包内的工单可以使用限制或门禁级别。",
    "package-tier-full-package": "包内的工单不能使用完整级别；请先移出包。",
    "package-branch-needs-git": "集成分支只适用于 Git 项目。",
    "package-branch-has-merges":
      "该分支已有工单合入；请先关闭包再更换或清除分支。",
    "package-branch-merge-failed": "无法把包的分支合入基础分支：",
    "package-branch-source-missing": "无法确定该工单的分支。",
    "package-branch-invalid": "分支名称无效。",
    "package-branch-missing":
      "包的分支不存在，但已有工单合入其中；请先恢复分支再关闭包。",
    "package-branch-ticket-merged":
      "该工单已合入包的集成分支；关闭包之前不能把它移出。",
    "no-conversation": "尚无对话",
    "conversation-unknown": "对话时间待核实",
    "labels-conflict": "标签冲突",
    "agent-busy": "Agent 仍在工作",
    "terminal-open": "请先关闭 terminal",
    "script-running": "workspace script 仍在运行",
    "git-dirty": "Git 有未提交修改",
    "git-no-upstream": "Git 没有可验证的 upstream",
    "git-unpushed": "Git 有未推送提交",
    "git-unmerged": "分支有尚未合并到基础分支的工作",
    "git-detached": "Git 处于 detached HEAD",
    "git-unknown": "无法核实 Git 状态",
    "directory-unavailable": "目录不可用",
    "native-archive-unknown": "归档结果待人工核实",
    "changed-during-check": "检查期间状态已变化",
    "label-sync-incomplete": "标签同步未完成",
    "workspace-unavailable": "workspace 不可用或正在归档",
    "archive-restored-workspace-unavailable":
      "任务已放回看板，但 workspace 不在宿主活跃清单中；请核实原生状态",
  },
  conversationReasons: {
    "replay-timestamp": "Paseo 回放历史时用水合时刻打戳，已改用记录的上下界",
    "truncated-window": "只读取了有限的历史窗口",
    "timeline-unreadable": "时间线读取失败",
    "child-enumeration-unavailable": "无法枚举 provider 子 agent",
    "child-timeline-unreadable": "子 agent 时间线读取失败",
  },
  archiveConfirmedByUser: "归档结果已由用户确认",
  mutationErrors: {
    "The factory is not active; this setting is saved in the board":
      "factory 未启用；这个设置保存在看板中。请刷新后重试。",
    "The factory has errors; fix its files before editing here":
      "factory 有错误；请先修正它的文件，再在这里编辑。",
    "The factory changed on disk and was loaded again; check the change and try again":
      "factory 的文件已在磁盘上修改，已重新加载；请检查修改后重试。",
    "The factory edit is invalid": "factory 不接受这个修改，已撤销：",
    "This pipeline is no longer in the factory":
      "factory 中已没有这个流水线。请刷新。",
    "This project is no longer in Paseo": "Paseo 中已没有这个项目。请刷新。",
    "A renamed stage takes the id of another stage":
      "重命名后的阶段与另一个阶段同名；请换一个 id。",
    "Pick one of the gate's options: each one names the stage the task goes to":
      "请选择这个关卡的一个选项：每个选项都指明任务要进入的阶段。",
    "Only the user answers a pipeline gate, in Decisões":
      "只有用户可以在 Decisões 中回答流水线关卡。",
    "This card holds an open pipeline gate; answer it instead of archiving it":
      "这张卡片对应一个未回答的流水线关卡；请回答它，而不是归档。",
    "This prompt comes from the factory; edit worker.md in the factory":
      "这个提示词来自 factory；请在 factory 中编辑 worker.md。",
    "card-order-changed": "列内任务顺序或成员已改变，请刷新后重试。",
    "card-order-invalid":
      "排序无效；只能移动当前任务并保留其它任务的相对顺序。",
    "card-order-mover-unavailable":
      "任务已移列、归档或正在绑定，无法排序；请刷新。",
    "stage-group-changed":
      "原分组定义已改变或已删除，撤销未执行；请刷新后重新选择分组。",
    "stage-task-changed": "任务已被修改，撤销未执行；请刷新后核实当前分组。",
    "No workspace was created": "没有创建 workspace，请重试。",
    "Only a draft can be refined": "只有草稿可以完善。",
    "Orchestrator no longer exists": "编排器已不存在，请刷新。",
    "No orchestrators selected": "没有选择编排器。", // CUSTOM(bulk-orchestrator-agent)
    "provider-model-invalid": "请选择提供方和模型（provider/model）。", // CUSTOM(bulk-orchestrator-agent)
    "Pool no longer exists": "资源池已不存在，请刷新。", // CUSTOM(resource-pools)
    "Add a Done group first": "请先添加 Done 分组。",
    "Only a Done task with a workspace can be finished":
      "只有带 workspace 的 Done 任务可以收尾。",
    "This task runs in the project folder; its work is already on the branch":
      "这个任务直接运行在项目文件夹里，改动已经在当前分支上。",
    // CUSTOM(projects-assistant)
    "A delivery step is already running for this task":
      "该任务已有交付步骤在运行。",
    "Nothing to dismiss for this task": "该任务没有可忽略的事项。",
    "Only a task in review or done with a workspace can be delivered":
      "只有带 workspace 且处于审核或完成的任务可以交付。",
    "This agent is not managed by the Project Manager":
      "该 agent 不由 Project Manager 管理。",
    // CUSTOM(assistant-cards)
    "This card is from an earlier run of the task":
      "这张卡片来自该任务较早的一次运行。",
    "This task is already closed":
      "该任务已经结束；要继续，请在看板上重新打开它。",
    "This question was already answered or replaced":
      "这个问题已经回答过，或已被新问题取代。",
    "The task's agent is not waiting for an answer":
      "该任务的 agent 没有在等待回答。",
    "This task's project is not a git repository":
      "该任务的项目不是 git 仓库。",
    "A git action is already running for this task":
      "该任务已有 git 操作在运行。",
    "No agent of this task can write the description":
      "该任务没有可撰写描述的 Agent。",
    "Nothing to commit": "没有可提交的改动。",
    "This Paseo cannot ask an agent side questions":
      "此 Paseo 版本不支持向 Agent 提侧问。",
    "The agent gave no answer": "Agent 没有回答。",
    "The git action failed": "git 操作失败。",
    "Add a Ready to start group first": "请先添加 Ready to start 分组。",
    "Choose a project for this task": "请先为任务选择项目。",
    "This chat is not a Workboard refinement":
      "这个会话不是 Workboard 的完善会话。",
    "The task already started": "任务已经开始。",
    "The ticket is already being written": "工单正在撰写中。",
    "The agent wrote no ticket": "Agent 没有写出工单。",
    "Storage is unavailable": "存储不可用，请重新打开 Workboard 后重试。",
    "Paseo directory pagination is incomplete":
      "Paseo 目录清单不完整，请刷新后重试。",
    "Paseo plugin IPC unavailable":
      "Paseo 插件通信不可用，请重新打开 Workboard。",
    "Paseo disconnected": "Paseo 连接中断，请重新连接。",
    "Paseo request failed": "Paseo 请求失败，请重试。",
    "Unexpected Paseo response type":
      "Paseo 返回了无法识别的响应，请刷新后重试。",
    "Workboard bridge closed": "Workboard 通信已关闭，请重新打开。",
    "Paseo workspace pin response workspace mismatch":
      "Paseo 置顶响应对应了其它 workspace，请刷新后核实。",
    "Paseo workspace pin rejected": "Paseo 拒绝了 workspace 置顶操作，请重试。",
    "Paseo did not apply the workspace pin":
      "Paseo 未完成 workspace 置顶，请刷新后核实。",
    "Paseo did not remove the workspace pin":
      "Paseo 未取消 workspace 置顶，请刷新后核实。",
    "Workboard installation mismatch; use the manifest plugin ID":
      "Workboard 安装标识不匹配，请使用 manifest 中的插件 ID。",
    "Paseo did not provide its plugin API":
      "Paseo 未提供插件 API，请重新打开 Workboard。",
    "Workboard stopped": "Workboard 已停止，请重新打开。",
    "Task no longer exists": "任务已不存在，请刷新。",
    "Orchestrator is disabled": "编排器已停用，请先启用。",
    "Choose a valid start time": "请选择有效的开始时间。",
    "Add a Scheduled group to schedule tasks": "请先添加“已排程”类型的分组。",
    "Only a task without a workspace can be scheduled":
      "只有尚未关联 workspace 的任务可以排程。",
    "Workboard storage belongs to another Paseo host":
      "存储数据属于另一个 Paseo host，无法修改。",
    "Paseo disconnected during refresh": "刷新时 Paseo 连接中断，请重试。",
    "Settings changed; refresh before saving": "设置已变化，请刷新后再保存。",
    "Groups cannot be reordered here": "请在看板上调整分组顺序。",
    "Group order changed; refresh before saving":
      "分组顺序已变化，请刷新后再保存。",
    "A workspace binding still uses this group; finish binding first":
      "绑定操作仍使用此分组，请先完成或取消绑定。",
    "Move the drafts out before deleting this group or changing its type":
      "请先移走草稿，再删除分组或改变其类型。",
    "Workspaces changed; refresh before deleting a group":
      "workspace 已变化，请刷新后再删除分组。",
    "Paseo is disconnected": "Paseo 未连接，请重试连接。",
    "Choose a To do group for a new draft": "新草稿需要待开始类型分组。",
    "Group order changed; refresh before reordering":
      "分组顺序已变化，请刷新后再调整。",
    "Group order is invalid": "分组顺序无效，请刷新后重试。",
    "Task is archived": "任务已归档，请到归档页处理。",
    "Task changed; refresh before saving": "任务已变化，请刷新后再保存。",
    "Task already has a workspace": "任务已绑定 workspace，请刷新。",
    "Add an In progress group before starting work":
      "请先添加进行中类型分组，再开始工作。",
    "Choose a working or completed group for the workspace":
      "请为 workspace 选择工作中或终态分组。",
    "A previous binding is pending; retry its original target":
      "上一次绑定尚未完成，请重试原目标或取消绑定。",
    "Group no longer exists": "分组已不存在，请刷新。",
    "Workspace binding is still pending":
      "workspace 绑定尚未完成，请先完成或取消绑定。",
    "Start work and bind a workspace first": "请先开始工作并绑定 workspace。",
    "Only canceled, unbound drafts can be archived here":
      "这里只能归档已废弃且未绑定的草稿。",
    "Binding workspace is unavailable":
      "绑定的 workspace 不可用，请核实后重试或取消绑定。",
    "Workspace is unavailable or archiving": "workspace 不可用或正在归档。",
    "Workspace labels changed; refresh before changing stage":
      "workspace 标签已变化，操作未执行；请刷新后再调整分组。",
    "Workspace labels changed during synchronization":
      "同步期间 workspace 标签已变化，请刷新后核实。",
    "Label synchronization could not be verified":
      "无法核实标签同步结果，请刷新后核实。",
    "Native archive returned no timestamp":
      "无法核实原生归档结果，请到归档页处理。",
    "Native workspace still active after archive response":
      "归档响应后 workspace 仍活跃，请核实原生状态。",
    "archive-draft-group-unavailable":
      "原分组类型已改变，不再支持草稿；归档记录已保留。",
    // CUSTOM(archive-task)
    "archive-task-not-finished": "只有已完成或已取消的任务可以归档，请刷新。",
    "archive-task-workspace-unavailable":
      "任务的 workspace 不再活跃或正在归档，请刷新。",
    "archive-task-busy": "任务的 Agent 仍在运行，请等它结束再归档。",
    "group-tasks-in-use": "分组内还有任务，请先移走任务。",
    "group-default-in-use": "此分组是默认落点，请先在设置中更改对应默认分组。",
    "group-default-start-work-invalid":
      "开始工作默认分组只能选择现有的进行中类型组，请更换默认分组。",
    "group-default-terminal":
      "未标记 workspace 的默认落点不能是已完成或已废弃类型；请先选择非终态默认分组，再修改该组类型。",
    "detach-draft-stale": "任务已变化，请刷新后再还原草稿。",
    "detach-draft-missing": "该草稿的合并记录已不存在，请刷新。",
    "detach-draft-id-in-use":
      "原草稿 ID 已被其它任务占用，无法还原；合并记录已保留。",
    "detach-draft-text-changed":
      "合并时追加的文本已改变或存在多个匹配，无法安全移除；合并记录已保留。",
    "detach-draft-archived": "已归档任务无法还原合并草稿；合并记录已保留。",
    "cancel-binding-missing": "任务没有待处理的绑定。",
    "cancel-binding-changed": "绑定已变化，请刷新后再取消。",
    "archive-resolution-stale": "任务或归档记录已变化，请刷新后再处理。",
    "archive-resolution-unavailable": "任务没有待核实的归档结果。",
    "archive-group-unavailable":
      "原分组已删除，无法放回该分组。请先恢复分组配置。",
  },
  packages: {
    title: "包",
    allPackages: "全部包",
    listColumns: "列数",
    listSize: "大小",
    listHideDetails: "隐藏详情",
    backlogView: "待办池",
    scheduledView: "已计划",
    toDo: "待办",
    moveToDo: "→ 待办",
    moveReady: "▶ 准备开始",
    emptyList: "没有任务",
    columnsView: "列",
    packagesView: "包",
    noPackage: "未加入包",
    addToPackage: "添加到包",
    removeFromPackage: "从包中移除",
    askPmToGroup: "让 PM 分组",
    searchOrCreate: "搜索或创建包…",
    createPackage: "创建包“{name}”",
    selected: "已选择 {count} 个工单",
    clear: "清空",
    adjust: "调整",
    undo: "撤销",
    added: "{count} 个工单已加入 {name}",
    adjustTitle: "调整包",
    name: "名称",
    color: "颜色",
    triggerNight: "每晚",
    triggerClose: "关闭时",
    runGate: "立即运行门禁",
    closePackage: "关闭包",
    detailTitle: "包",
    progress: "{merged}/{total} 已合并",
    gateNone: "尚未运行门禁",
    gateNotConfigured: "未配置",
    gateRunning: "门禁运行中",
    gatePassed: "门禁通过",
    gateFailed: "门禁失败",
    gateMissingDeps: "门禁缺少依赖",
    gateError: "门禁错误",
    suspect: "可疑",
    tickets: "工单",
    runs: "门禁记录",
    noRuns: "尚未运行门禁。",
    noTickets: "该包还没有工单。",
    noPackages: "还没有包。选择工单后点“添加到包”。",
    tier: { restricted: "限制", gate: "门禁", full: "完整" },
    mergeOrder: "合并顺序",
    notMerged: "尚未合并",
    gateOutput: "输出",
    everyMerges: "每 N 次合并",
    branch: "集成分支",
    branchHint:
      "可选。该包工单之后合入此分支，包关闭时它再合入基础分支。已经合入的工单留在基础分支。",
    branchPlaceholder: "例如 pkg/auth",
    proposeClose: "建议关闭",
    proposedClose: "已请 PM 提议关闭这个包。",
    gateAfterMerge: "此合并后的门禁",
    gatePending: "尚未运行",
    mergeTarget: "合并到",
    dropToPackage: "拖放以加入 {name}",
    save: "保存",
    cancel: "取消",
    menu: "更多操作",
    // CUSTOM(packages): the package modal's sub-tabs, action groups and action tooltips.
    tabs: { summary: "概览", tickets: "工单", gate: "门禁记录" },
    statusOpen: "进行中",
    statusClosed: "已关闭",
    lastGate: "最近一次门禁",
    gateConfig: "门禁配置",
    gateCommand: "命令",
    env: "环境变量",
    envNone: "无",
    trigger: "触发",
    triggerNone: "仅手动",
    groupGate: "门禁",
    groupClose: "关闭",
    hints: {
      runGate: "立即在集成后的代码上运行整个包的测试（类型检查 + 测试）。",
      adjust: "修改名称、集成分支，以及门禁何时运行（每晚、关闭时）。",
      proposeClose: "在 Decisões 中创建一张卡片，请求同意关闭。",
      closePackage: "立即关闭并运行门禁。没有确认。",
    },
  },
  bootErrors: {
    "invalid-storage-data":
      "已保存的 Workboard 数据无法解析，自动重试已停止。请联系维护者修复存储数据。",
    "unsupported-storage-version":
      "已保存的数据版本无法识别，自动重试已停止。请联系维护者处理存储数据。",
  },
  confirmArchived: "确认已归档",
  confirmArchivedConfirm:
    "确认“{name}”已经归档？这会保留归档记录，任务仍在归档页。",
  restoreTask: "放回看板",
  restoreTaskConfirm:
    "将“{name}”放回看板？将清除归档记录，任务回到原分组；此操作不会恢复原生 workspace 或目录。",
  cancelBinding: "取消绑定",
  cancelBindingConfirm:
    "取消“{name}”的绑定？之前创建或关联 workspace 的操作未完成，取消后可重新选择操作；已创建或关联的 workspace 会保留。",
  cancelBindingBusy: "绑定操作仍在进行中，请稍后再试。",
};

const en: typeof zh = {
  confirmationFailed: "The operation did not complete. Refresh and retry.",
  clearSearch: "Clear search",
  conflictCount: "{count} conflicts",
  mutationPending: "This control is already submitting. Try again shortly.",
  navigationUnavailable:
    "Workspace navigation is unavailable here. Open it from the Paseo workspace list.",
  groupKeyboardHint:
    "Press to open group options; Alt/Meta+Left/Right Arrow reorders.",
  startNeedsWorkspace: "Select a workspace to attach.",
  startNeedsDirectory: "Enter a workspace directory.",
  startNeedsGitProject: "Select a Git project to create a worktree.",
  undoMove: "Undo move",
  // CUSTOM(no-orchestrator-warning)
  noOrchestrator:
    "No orchestrator is set up for project {project}. Set one up in the Orchestrators tab.",
  noOrchestratorNoProject:
    "No orchestrator takes tasks without a project. Set one up in the Orchestrators tab.",
  undoMoveHint:
    "Return to the previous group within 8 seconds; task changes invalidate undo.",
  undoMoveExpired:
    "Undo expired or the task changed. Refresh and move it manually.",
  moveUndone: "The task was returned to its previous group.",
  locale: "en",
  orchestrator: "Orchestrator",
  orchestratorAutomatic: "Automatic (by project)",
  openAgent: "Open agent",
  openAgentHint: "Open this task's agent chat",
  agentGone: "This task's agent no longer exists.",
  openInPanel: "Open in panel",
  closeMenu: "Close menu",
  factory: {
    differences: "factory: {mode}, {count} differences",
    loading: "factory: {mode}, loading…",
    invalid: "factory: {mode}, no valid factory yet",
    errors: "{count} error(s); the last valid factory is kept: {first}",
    active: "factory: active, revision {revision}",
    activeNoRevision: "factory: active",
    writes:
      "The factory is active: changes here are written to its files and committed (ui: …).",
  },
  ticketPanel: {
    close: "Close panel",
    description: "Description",
    emptyDescription: "No description.",
    loadingDescription: "Loading the description…",
    descriptionFailed: "The description could not be read.",
    created: "Created",
    updated: "Updated",
    summary: "Last reply",
    ticketTab: "Ticket",
    agentTab: "Agent",
    resize: "Resize panel",
  },
  pools: {
    title: "Resource pools",
    intro:
      "Orchestrators in a pool share its limit: a task starts only with a free slot in its orchestrator and in its pool. Below the RAM floor nothing of the pool starts.",
    add: "New pool",
    name: "Name",
    maxConcurrent: "At a time",
    minFreeRam: "Min. free RAM (%)",
    minFreeRamPlaceholder: "none",
    remove: "Remove",
    save: "Save pools",
    empty: "No pools.",
    none: "No pool",
    label: "Pool",
    poolHint: "Shares the pool's limit with the other orchestrators in it.",
    holdPool: "Waiting: pool “{pool}” is full ({running}/{max})",
    holdRam: "Waiting for RAM: {free}% free, pool “{pool}” needs {min}%",
    holdSettle:
      "Waiting for RAM to settle: pool “{pool}” just started an agent; the next one starts at {time}",
    holdFolder: "Waiting: “{task}” is not delivered yet in {directory}",
  },
  night: {
    badge: "Night",
    title: "Night tasks",
    open: "Night window open",
    opensAt: "Opens at {time}",
    waiting: "{count} waiting",
    from: "From",
    to: "To",
    windowHint:
      "Night tasks start only inside this window, whatever the orchestrator's own schedule. An end before the start crosses midnight.",
    shutdown: "Power off the computer when done",
    shutdownHint:
      "When the night's tasks are done (or the window closes) and no other agent is running, a 5-minute countdown starts; then the computer powers off. Cancel it here or on the board.",
    command: "Power-off command",
    commandPlaceholder: "systemctl poweroff",
    save: "Save",
    log: "Recent activity",
    poweringOff: "Powering off this computer in {time}",
    cancel: "Cancel",
  },
  panel: {
    title: "Orchestrators",
    boardTab: "Board",
    intro:
      "Each orchestrator takes tasks from Ready to start: the ones chosen for it, and unassigned ones of its project. A project's own orchestrator comes before an All projects one.",
    create: "New orchestrator",
    newName: "Orchestrator",
    empty:
      "No orchestrators yet. Create one so Ready to start tasks start on their own.",
    open: "Open",
    gone: "This orchestrator was deleted.",
    closeTab: "Close",
    run: "Run now",
    runHint: "Start a run now: up to one batch of tasks",
    stop: "Stop",
    stopHint: "Stop this run: no new tasks start; running agents keep going",
    save: "Save",
    delete: "Delete orchestrator",
    deleteConfirm:
      "Delete “{name}”? Tasks chosen for it go back to automatic. Running agents are not touched.",
    name: "Name",
    project: "Project",
    projectHint:
      "All projects: takes unassigned tasks of projects that have no orchestrator of their own.",
    schedule: "Schedule",
    scheduleKinds: {
      automatic: "Automatic",
      window: "Time window",
      daily: "Daily times",
      manual: "Manual",
    },
    scheduleHints: {
      automatic:
        "Always on: a task moved to Ready to start begins as soon as a slot is free, any time of day.",
      window:
        "Takes tasks on its own, only between these hours on the chosen days. An end before the start crosses midnight.",
      daily:
        "At each time, takes one batch from Ready to start, then waits for the next time.",
      manual:
        "Takes nothing on its own: tasks wait in Ready to start until you press Run now, which takes what is there at that moment.",
    },
    scheduleManual: "Manual",
    enabled: "Enabled",
    disabled: "Disabled",
    // CUSTOM(resource-pools)
    projectFirst:
      "First of its project: takes the tasks with no orchestrator chosen",
    projectOther:
      "Takes only the tasks chosen for it; the others go to the project's first orchestrator",
    firstDisabled:
      "Disabled, and tasks of {project} wait for it ({count}): the project's other orchestrators won't take them. Enable it, or move another orchestrator above it.",
    moveUp: "Move up",
    moveDown: "Move down",
    daysLabel: "Days",
    days: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
    everyDay: "Every day",
    at: "at",
    from: "From",
    to: "To",
    times: "Times (HH:MM, comma separated)",
    maxConcurrent: "At a time",
    batchSize: "Tasks per run",
    maxCheckpoints: "Checkpoints per task", // CUSTOM(task-checkpoints)
    maxCheckpointsHint:
      "Automatic resumes of a long task before it goes to Needs you",
    atCheckpoint: "at a checkpoint",
    atCheckpointStat: "At checkpoint",
    agent: "Agent",
    agentHint: "provider/model, mode, thinking",
    // CUSTOM(bulk-orchestrator-agent)
    select: "Select",
    selected: "{count} selected",
    selectAll: "Select all",
    clearSelection: "Clear",
    changeAgent: "Change agent",
    changeAgentTitle: "Change the agent of {count} orchestrators",
    changeAgentHint: "Starts from the first selected orchestrator's settings",
    apply: "Apply",
    provider: "Provider/model",
    mode: "Mode",
    thinking: "Thinking",
    workspace: "Workspace",
    worktree: "Worktree per task (default)",
    folder: "Directly in the project folder (no worktree)",
    worktreeHint:
      "Each task of a git project gets its own worktree, so several can run at once. A project that is not a git repository always runs in its folder.",
    folderHint:
      "Tasks run one at a time in this project folder and commit to the branch the folder is on. No worktree is created.",
    folderConcurrency:
      "Folder mode runs one task at a time; the limit is locked at 1.",
    instructions: "Instructions",
    instructionsPlaceholder: "Prepended to every task prompt",
    running: "running",
    waiting: "waiting",
    active: "Active",
    next: "next",
    runningNow: "Running now",
    nothingRunning: "Nothing running.",
    log: "Log",
    logEmpty: "Nothing logged yet.",
    idle: "Idle",
    nextRun: "Next run {time}",
    enableHint: "Disabled: takes no tasks at all; running agents keep going",
    disabledRunHint: "Orchestrator is disabled: enable it to run",
    unsaved: "Unsaved changes",
    subTabs: {
      overview: "Overview",
      general: "General",
      schedule: "Schedule",
      agent: "Agent",
      prompts: "Prompts",
    },
    sections: {
      identity: "Identity",
      scheduleWhen: "When it runs",
      scheduleHow: "How much it takes",
      agent: "Agent",
      skillsMemory: "Skills and memory",
      instructions: "Instructions",
      systemPrompt: "System prompt",
    },
    dangerZone: "Danger zone",
    dangerHint: "Deleting cannot be undone. Running agents are not touched.",
    statNext: "Next run",
    statState: "State",
  },
  refine: "Refine",
  refineOpen: "Open chat",
  refineHint:
    "Run the spec stage in a chat with an agent; /write-ticket [focus] writes the spec into the ticket",
  refinementStatus: {
    chatting: "Refining · /write-ticket in the chat closes it",
    writing: "Writing the ticket…",
    written: "Ticket written · move it to Ready to start",
    failed: "Writing the ticket failed",
  },
  orchestrationStatus: {
    starting: "starting",
    running: "running",
    finished: "finished",
    failed: "failed",
    queued: "waiting to continue",
    waiting: "waiting at a checkpoint", // CUSTOM(task-checkpoints)
  },
  finish: {
    labels: {
      commit: "Commit",
      pr: "PR description",
      merge: "Merge into project",
    },
    hints: {
      commit:
        "Commit everything uncommitted in the worktree, with a generated message",
      pr: "Ask the task's agent for a pull request description; no PR is created",
      merge:
        "Commit what is left and merge the branch into the project's main branch",
    },
    running: {
      commit: "Committing…",
      pr: "The agent is writing the PR description…",
      merge: "Merging…",
    },
    committed: "Committed",
    merged: "Merged into the project",
    copy: "Copy description",
    copied: "PR description copied.",
    copyFailed: "Could not copy.",
  },
  // CUSTOM(usage-limit)
  limit: { paused: "paused by the usage limit", until: "until" },
  // CUSTOM(task-checkpoints)
  checkpoint: {
    word: "checkpoint",
    until: "waiting until",
    nextPass: "resuming on the next pass",
    details: "Progress and checkpoint log",
    progress: "Progress",
    log: "Checkpoint log",
    entry: "Checkpoint {n}: {text}",
    noItems: "The agent has not reported a checklist yet.",
  },
  review: {
    title: "Ready to review",
    noSummary:
      "The agent left no summary. Open the workspace to see what it did.",
    more: "Show more",
    less: "Show less",
    done: "Done",
    doneHint: "Accept the work and move the task to Done",
    continue: "Continue task",
    continueHint:
      "Send the task back to Ready to start and give your feedback to the same agent",
    feedback: "What is still missing? (optional)",
    send: "Send back",
    cancel: "Cancel",
    queued:
      "Feedback queued; the orchestrator hands it to the agent on its next pass.",
    options: "Answer in one tap",
    recommended: "recommended",
    why: "Why",
  },
  title: "Workboard",
  addTask: "New task",
  search: "Search tasks or projects",
  allProjects: "All projects",
  unassigned: "Unassigned",
  attention: "Needs attention",
  filters: "Filters",
  allStates: "All states",
  agentFilter: "Agent activity",
  requestFilter: "PR / MR status",
  filterSummary: "{count} / {total} tasks · {filters} filters",
  filterSaveFailed:
    "Filters are applied but could not be remembered. Check client storage permissions.",
  clearFilters: "Clear filters",
  requestFilters: {
    all: "All states",
    none: "Not linked",
    open: "Open",
    draft: "Draft",
    merged: "Merged",
    closed: "Closed",
    unknown: "Unknown state",
    "checks-failed": "CI failed",
    "changes-requested": "Changes requested",
    unavailable: "Unavailable",
  },
  quickCreate: "Task title, Enter to create",
  quickCreateHint:
    "Creates a draft only. Link a workspace when you start work.",
  quickCreated: "Draft created. Add another whenever you are ready.",
  quickCreatedHidden: "Draft created; the current filters hide it.",
  taskCreated: "Draft created.",
  taskUpdated: "Task updated.",
  taskUpdatedHidden: "Task updated; the current filters hide it.",
  quickCreateFailed:
    "Could not create the draft. Your title is kept; try again.",
  attentionReason: "Needs attention because",
  attentionActivity: {
    waiting: "An agent is waiting for input or permission",
    error: "An agent failed; open the workspace to inspect it",
    attention: "An agent has an unread reply",
  },
  openWorkspace: "Open workspace",
  pinAutomatic:
    "Paseo sidebar: automatically pinned by Workboard. Leaving In progress removes this pin.",
  pinManual:
    "Paseo sidebar: existing or manual pin. Workboard will not remove it automatically.",
  archive: "List archived",
  showArchived: "Show archived",
  archivedLimit: "How many",
  archivedLimits: {
    "10": "Last 10",
    "20": "Last 20",
    "50": "Last 50",
    all: "All",
  },
  archivedBadge: "Archived",
  settings: "Settings",
  redeployPaseo: "Build and redeploy Paseo",
  redeployPaseoConfirm:
    "Builds and installs Paseo if the installed build is behind the committed source, then restarts the Paseo daemons and windows. Every running agent stops.",
  redeployPaseoFailed: "Could not start the redeploy.",
  dismiss: "Dismiss",
  refresh: "Refresh",
  save: "Save",
  cancel: "Cancel",
  working: "Working…",
  edit: "Edit",
  notes: "Notes",
  details: "Show details",
  dragTask: "Drag task to another stage",
  dragGroup: "Drag to reorder group",
  groupOptions: "Group options",
  groupLocator: "Find group",
  collapseColumn: "Collapse column",
  expandColumn: "Expand column",
  moveCardUp: "Move task up",
  moveCardDown: "Move task down",
  cardOrderHint:
    "Reorder in this column with Alt+Up/Down Arrow. With filters, only this task moves; other tasks retain relative order.",
  resetCardOrder: "Restore activity order",
  dropToReorder: "Reorder tasks in this column",
  moveGroupLeft: "Move left",
  moveGroupRight: "Move right",
  fitColumns: "Fit columns to width",
  resizeColumn: "Resize column",
  resizeHint:
    "Drag to resize, double-click to reset. Arrow keys resize; Home resets.",
  resetColumnWidth: "Reset column width",
  dropToGroup: "Move to: {group} · Esc to cancel",
  dropToStart: "Move to: {group} · Release to choose a workspace",
  dropHere: "Release to move into this group",
  dragCancelHint: "Esc to cancel",
  groupDragHint: "Release to save group order · Esc to cancel",
  dragChanged: "The task changed. This drag was canceled.",
  layoutSaveFailed:
    "Could not remember the column layout. This session is updated; check client storage permissions.",
  layoutSaved: "Group order saved",
  hideDetails: "Hide details",
  changeRequestStates: {
    open: "Open",
    draft: "Draft",
    merged: "Merged",
    closed: "Closed",
    unknown: "Unknown state",
  },
  checks: { pending: "CI pending", success: "CI passed", failure: "CI failed" },
  reviews: {
    approved: "Approved",
    changes_requested: "Changes requested",
    pending: "Awaiting review",
  },
  changeRequestUnavailable: "MR / PR information is unavailable",
  openChangeRequestError: "Could not open the MR / PR link",
  start: "Start work",
  startHint: "Choose a project and create or link a workspace.",
  status: "Status",
  create: "Create draft",
  update: "Save changes",
  titleField: "Title",
  description: "Description (optional)",
  // CUSTOM(workboard-images)
  pasteImageHint: "Paste an image to attach it.",
  taskModal: {
    insert: "Insert",
    insertImage: "Image…",
    insertChecklist: "Checklist item",
    insertCriteria: "Acceptance criteria",
    insertOutOfScope: "Out of scope",
    criteriaHeading: "Acceptance criteria",
    outOfScopeHeading: "Out of scope",
    project: "Project",
    orchestrator: "Orchestrator",
    createIn: "Create in",
    saveHint: "Ctrl+Enter saves",
    when: "When",
    whenReady: "Not scheduled",
    whenNight: "Night",
    whenAt: "At a time",
    atHint: "Local time, as YYYY-MM-DD HH:MM.",
    atInvalid: "Not a valid date and time.",
    atPast: "That time is in the past.",
    goesToScheduled: "Goes to Scheduled",
  },
  uploadingImage: "Uploading image…",
  imageTooLarge: "The image is larger than 10 MB.",
  imageUploadFailed: "Couldn't attach the image: ",
  removeImage: "Remove image",
  imageMissing: "Image unavailable",
  resumeBinding: "Resume the previous operation using the same workspace.",
  selectProject: "Select project",
  newWorkspace: "New workspace",
  existingWorkspace: "Link existing workspace",
  chooseWorkspace: "Choose workspace",
  chooseSource: "Choose how to create it",
  directory: "Directory",
  worktree: "Git worktree",
  worktreeName: "Worktree name (optional)",
  noWorkspace: "Draft · no workspace",
  noConversation: "No conversation yet",
  unknownConversation: "Conversation time needs verification",
  conversationAtLeast: "No earlier than {date}",
  conversationAtMost: "No later than {date}",
  expires: "Archives {date}",
  overdue: "Due; waiting for checks",
  syncing: "Syncing",
  retry: "Retry",
  connected: "Connected",
  disconnected: "Data is stale; changes are paused",
  loading: "Loading tasks…",
  loadError: "Could not load the board",
  empty: "No tasks here yet",
  emptyFiltered: "No tasks match these filters",
  conflict: "Label conflict",
  conflictSummary: "Conflicting task labels ({count})",
  conflictHint:
    "Choose one group for each task below to resolve its conflicting status labels.",
  resolveConflict: "Choose group",
  archived: "Archive",
  back: "Back to board",
  // CUSTOM(delete-task)
  deleteTask: "Delete task",
  deleteTaskConfirm: "Delete task {name}? This can't be undone.",
  archiveDraft: "Archive draft",
  archiveTask: "Archive task", // CUSTOM(archive-task)
  archiveDraftConfirm:
    "Archive draft “{name}”? It will leave the board. You can restore it to its original group from Archive.",
  autoArchive: "Automatic archive",
  autoArchiveMigrationPaused:
    "An upgrade added a Canceled group whose label may match existing workspaces. Automatic archive was turned off. Review due tasks before re-enabling it; due tasks require confirmation first.",
  archiveAfterDays: "Days before automatic archive",
  archiveAfterDaysHint:
    "Enter an integer from 0 to 365, then save. 0 archives as soon as the task is Done or Canceled.",
  archiveAfterDaysInvalid: "Enter an integer from 0 to 365.",
  defaultDraftGroupSetting: "Default group for new drafts",
  defaultStartGroupSetting: "Default group for unlabeled workspaces",
  defaultStartWorkGroupSetting: "Default Start work group (In progress)",
  defaultByKind: "Automatic (by group type)",
  detachDraft: "Restore merged draft",
  detachDraftConfirm:
    "Restore “{name}” as an independent draft and remove its originally appended text from this task's notes?",
  autoArchiveHintNow:
    "Archive a workspace as soon as its task is Done or Canceled and the safety checks pass.",
  groupTypeHintsNow: {
    done: "Archives a workspace as soon as automatic archive is enabled and safety checks pass.",
    canceled:
      "Archives a workspace as soon as automatic archive is enabled and safety checks pass. Drafts can be archived manually.",
  },
  autoArchiveHint:
    "Archive a completed or canceled workspace after {days} days since its last conversation.",
  enableAutoArchive: "Enable automatic archive",
  enableAutoArchiveConfirm:
    "{count} task(s) are currently due. Enabling this will archive their workspaces after safety checks, which may stop agents and terminals and remove managed worktrees.",
  enable: "Enable",
  pinInProgressWorkspaces: "Pin in-progress tasks in the Paseo sidebar",
  pinInProgressHint:
    "Use the In progress group. Leaving it removes only the pin added by this plugin; manually pinned workspaces stay pinned.",
  settingsTitle: "Settings",
  generalSettings: "General",
  tmpCleanupTitle: "Scratch folder cleanup",
  tmpCleanupPath: "Path",
  tmpCleanupPathHint:
    "Each pass removes first-level entries only; the folder itself is never removed.",
  tmpCleanupHours: "Keep for (hours)",
  tmpCleanupHoursHint:
    "Entries not touched for this long are removed, at most once an hour.",
  tmpCleanupInvalid: "Enter an integer from 1 to 8760.",
  groups: "Groups",
  addGroup: "Add group",
  editGroup: "Edit group",
  deleteGroup: "Delete group",
  deleteGroupConfirm: "Delete group “{name}”? This cannot be undone.",
  groupName: "Group name",
  groupType: "Group type",
  groupLabel: "Workspace label",
  groupLabelPlaceholder: "Defaults to task:group-name",
  groupColor: "Group color",
  groupColorHint:
    "Used only on the board. It does not change task rules or workspace labels.",
  groupColors: {
    gray: "Gray",
    blue: "Blue",
    cyan: "Cyan",
    teal: "Teal",
    green: "Green",
    amber: "Amber",
    orange: "Orange",
    violet: "Violet",
    pink: "Pink",
    red: "Red",
  },
  groupsHint:
    "Saving or deleting a group takes effect immediately. Move tasks and change default destinations before deletion. Keep at least one Inbox, To do and Canceled group.",
  groupSaveFailed:
    "Saving failed. Your input is kept; check the error and try again.",
  groupTypeHints: {
    inbox:
      "The first Inbox group receives unlabeled workspaces when no default destination is configured. Importing does not write labels.",
    todo: "Receives Todo drafts. Creating a draft creates no workspace or conversation.",
    scheduled:
      "Night tasks and tasks with a start time wait here. Night tasks start inside the night window; a timed task moves to Ready to start at its time.",
    ready:
      "Refined drafts that may start. The orchestrator takes its tasks from here, top first.",
    "in-progress":
      "Pins only when automatic sidebar pinning is enabled. Leaving the group removes only the pin added by this plugin.",
    review:
      "Waits for human acceptance. An agent finishing does not mark the task done.",
    done: "Archives a workspace only when automatic archive is enabled, its last conversation is over {days} days old, and safety checks pass.",
    canceled:
      "Archives a workspace only when automatic archive is enabled, its last conversation is over {days} days old, and safety checks pass. Drafts can be archived manually.",
  },
  groupTasks: "{count} tasks",
  defaultGroup: "Default for drafts",
  defaultWorkspaceGroup: "Default for unlabeled workspaces",
  groupNotEmpty:
    "Move tasks first before deleting the group or changing a draft group's type.",
  groupDeleteNotEmpty: "Move the remaining tasks before deleting this group.",
  groupNeedsTodo: "Keep at least one To do group.",
  groupNeedsInbox: "Keep at least one Inbox group.",
  groupNeedsCanceled: "Keep at least one Canceled group for archiving drafts.",
  groupDefaultInUse:
    "This group is a default destination. Change its default group in settings first.",
  groupLabelDuplicate: "Each group needs a different label.",
  groupInvalid: "Enter a valid group name and label.",
  noStartGroup: "Add an In progress group in settings before starting work.",
  duePreview:
    "With this mapping, {count} due task(s) will be handled at the next check.",
  mappingPreview: "This mapping affects {count} linked task(s).",
  activity: {
    idle: "Idle",
    running: "Running",
    waiting: "Waiting",
    attention: "Needs attention",
    error: "Error",
  },
  stages: {
    inbox: "Inbox",
    todo: "To do",
    scheduled: "Scheduled",
    ready: "Ready to start",
    "in-progress": "In progress",
    review: "Review",
    done: "Done",
    canceled: "Canceled",
  },
  issues: {
    "package-not-found": "No package with that id.",
    "package-project-not-found": "No project with that id.",
    "package-task-not-found": "No ticket with that id.",
    "package-tasks-missing": "Some selected tickets were not found.",
    "package-project-mismatch":
      "A package is per project; some tickets belong to another project.",
    "package-closed": "That package is closed.",
    "package-not-empty": "Empty the package before deleting it.",
    "package-tier-needs-package":
      "Only a ticket in a package can use restricted or gate.",
    "package-tier-full-package":
      "A ticket in a package cannot use the full level; remove it from the package first.",
    "package-branch-needs-git": "An integration branch needs a git project.",
    "package-branch-has-merges":
      "Tickets already merged into this branch; close the package before changing or clearing it.",
    "package-branch-merge-failed":
      "Could not merge the package branch into the base:",
    "package-branch-source-missing": "Could not determine the ticket's branch.",
    "package-branch-invalid": "That is not a valid branch name.",
    "package-branch-missing":
      "The package branch is missing, but tickets already merged into it. Restore it before closing the package.",
    "package-branch-ticket-merged":
      "This ticket already merged into the package branch; it cannot leave the package before the package closes.",
    "no-conversation": "No conversation yet",
    "conversation-unknown": "Conversation time needs verification",
    "labels-conflict": "Label conflict",
    "agent-busy": "An agent is still working",
    "terminal-open": "Close the terminal first",
    "script-running": "A workspace script is still running",
    "git-dirty": "Git has uncommitted changes",
    "git-no-upstream": "Git has no verifiable upstream",
    "git-unpushed": "Git has unpushed commits",
    "git-unmerged":
      "Its branch has work that is not merged into the base branch yet",
    "git-detached": "Git is on a detached HEAD",
    "git-unknown": "Could not verify Git state",
    "directory-unavailable": "Directory is unavailable",
    "native-archive-unknown": "Archive result needs manual verification",
    "changed-during-check": "State changed during the check",
    "label-sync-incomplete": "Label sync is incomplete",
    "workspace-unavailable": "Workspace is unavailable or archiving",
    "archive-restored-workspace-unavailable":
      "Task restored to board, but the workspace is absent from the host active list; verify its native state",
  },
  conversationReasons: {
    "replay-timestamp":
      "Paseo stamps replayed history with the hydration moment; recorded bounds are used instead",
    "truncated-window": "Only a bounded history window was read",
    "timeline-unreadable": "The timeline could not be read",
    "child-enumeration-unavailable": "Provider children cannot be listed",
    "child-timeline-unreadable":
      "A provider child's timeline could not be read",
  },
  archiveConfirmedByUser: "Archive outcome confirmed by user",
  mutationErrors: {
    "The factory is not active; this setting is saved in the board":
      "The factory is not active; this setting is saved in the board. Refresh and retry.",
    "The factory has errors; fix its files before editing here":
      "The factory has errors. Fix its files before editing here.",
    "The factory changed on disk and was loaded again; check the change and try again":
      "The factory changed on disk and was loaded again. Check the change and try again.",
    "The factory edit is invalid":
      "The factory rejected this change, so it was undone:",
    "This pipeline is no longer in the factory":
      "This pipeline is no longer in the factory. Refresh.",
    "This project is no longer in Paseo":
      "This project is no longer in Paseo. Refresh.",
    "A renamed stage takes the id of another stage":
      "A renamed stage takes the id of another stage. Pick another id.",
    "Pick one of the gate's options: each one names the stage the task goes to":
      "Pick one of the gate's options. Each one names the stage the task goes to.",
    "Only the user answers a pipeline gate, in Decisões":
      "Only the user answers a pipeline gate, in Decisões.",
    "This card holds an open pipeline gate; answer it instead of archiving it":
      "This card holds an open pipeline gate. Answer it instead of archiving it.",
    "This prompt comes from the factory; edit worker.md in the factory":
      "This prompt comes from the factory. Edit worker.md in the factory.",
    "card-order-changed":
      "Column order or membership changed. Refresh and retry.",
    "card-order-invalid":
      "Invalid order. Move only the selected task and retain other tasks' relative order.",
    "card-order-mover-unavailable":
      "The task moved, was archived, or is binding. It cannot be reordered; refresh first.",
    "stage-group-changed":
      "The original group changed or was deleted. Undo was refused; refresh and choose a group again.",
    "stage-task-changed":
      "The task changed. Undo was refused; refresh and verify its current group.",
    "No workspace was created": "No workspace was created. Retry it.",
    "Only a draft can be refined": "Only a draft can be refined.",
    "Pool no longer exists": "The pool no longer exists. Refresh.", // CUSTOM(resource-pools)
    "No orchestrators selected": "No orchestrators selected.", // CUSTOM(bulk-orchestrator-agent)
    "provider-model-invalid": "Choose a provider and a model (provider/model).", // CUSTOM(bulk-orchestrator-agent)
    "Orchestrator no longer exists":
      "The orchestrator no longer exists. Refresh.",
    "Add a Done group first": "Add a Done group first.",
    "Only a Done task with a workspace can be finished":
      "Only a Done task with a workspace can be finished.",
    "This task runs in the project folder; its work is already on the branch":
      "This task runs in the project folder; its work is already on the branch.",
    // CUSTOM(projects-assistant)
    "A delivery step is already running for this task":
      "A delivery step is already running for this task.",
    "Nothing to dismiss for this task": "Nothing to dismiss for this task.",
    "Only a task in review or done with a workspace can be delivered":
      "Only a task in review or done with a workspace can be delivered.",
    "This agent is not managed by the Project Manager":
      "This agent is not managed by the Project Manager.",
    // CUSTOM(assistant-cards)
    "This card is from an earlier run of the task":
      "This card is from an earlier run of the task.",
    "This task is already closed":
      "This task is already closed. Reopen it on the board to continue it.",
    "This question was already answered or replaced":
      "This question was already answered or replaced.",
    "The task's agent is not waiting for an answer":
      "The task's agent is not waiting for an answer.",
    "This task's project is not a git repository":
      "This task's project is not a git repository.",
    "A git action is already running for this task":
      "A git action is already running for this task.",
    "No agent of this task can write the description":
      "No agent of this task can write the description.",
    "Nothing to commit": "Nothing to commit.",
    "This Paseo cannot ask an agent side questions":
      "This Paseo cannot ask an agent side questions.",
    "The agent gave no answer": "The agent gave no answer.",
    "The git action failed": "The git action failed.",
    "Add a Ready to start group first": "Add a Ready to start group first.",
    "Choose a project for this task": "Choose a project for this task first.",
    "This chat is not a Workboard refinement":
      "This chat is not a Workboard refinement. Open one from a card's Refine button.",
    "The task already started": "The task already started.",
    "The ticket is already being written":
      "The ticket is already being written.",
    "The agent wrote no ticket": "The agent wrote no ticket.",
    "Storage is unavailable":
      "Storage is unavailable. Reopen Workboard and retry.",
    "Paseo directory pagination is incomplete":
      "The Paseo directory list is incomplete. Refresh and retry.",
    "Paseo plugin IPC unavailable":
      "Paseo plugin communication is unavailable. Reopen Workboard.",
    "Paseo disconnected": "Paseo disconnected. Reconnect before retrying.",
    "Paseo request failed": "The Paseo request failed. Retry it.",
    "Unexpected Paseo response type":
      "Paseo returned an unexpected response. Refresh and retry.",
    "Workboard bridge closed": "Workboard communication is closed. Reopen it.",
    "Paseo workspace pin response workspace mismatch":
      "The Paseo pin response referred to another workspace. Refresh and verify it.",
    "Paseo workspace pin rejected":
      "Paseo rejected the workspace pin operation. Retry it.",
    "Paseo did not apply the workspace pin":
      "Paseo did not pin the workspace. Refresh and verify it.",
    "Paseo did not remove the workspace pin":
      "Paseo did not unpin the workspace. Refresh and verify it.",
    "Workboard installation mismatch; use the manifest plugin ID":
      "The Workboard installation ID does not match. Use the manifest plugin ID.",
    "Paseo did not provide its plugin API":
      "Paseo did not provide its plugin API. Reopen Workboard.",
    "Workboard stopped": "Workboard has stopped. Reopen it.",
    "Task no longer exists": "The task no longer exists. Refresh first.",
    "Orchestrator is disabled":
      "The orchestrator is disabled. Enable it first.",
    "Choose a valid start time": "Choose a valid start time.",
    "Add a Scheduled group to schedule tasks":
      "Add a Scheduled group before scheduling tasks.",
    "Only a task without a workspace can be scheduled":
      "Only a task without a workspace can be scheduled.",
    "Workboard storage belongs to another Paseo host":
      "Stored data belongs to another Paseo host and cannot be changed here.",
    "Paseo disconnected during refresh":
      "Paseo disconnected while refreshing. Retry the connection.",
    "Settings changed; refresh before saving":
      "Settings changed. Refresh before saving.",
    "Groups cannot be reordered here": "Reorder groups on the board.",
    "Group order changed; refresh before saving":
      "Group order changed. Refresh before saving.",
    "A workspace binding still uses this group; finish binding first":
      "A binding still uses this group. Finish or cancel it first.",
    "Move the drafts out before deleting this group or changing its type":
      "Move drafts out before deleting the group or changing its type.",
    "Workspaces changed; refresh before deleting a group":
      "Workspaces changed. Refresh before deleting the group.",
    "Paseo is disconnected": "Paseo is disconnected. Retry the connection.",
    "Choose a To do group for a new draft":
      "Choose a To do group for the new draft.",
    "Group order changed; refresh before reordering":
      "Group order changed. Refresh before reordering.",
    "Group order is invalid": "Group order is invalid. Refresh and retry.",
    "Task is archived": "The task is archived. Open Archive to resolve it.",
    "Task changed; refresh before saving":
      "The task changed. Refresh before saving.",
    "Task already has a workspace":
      "The task already has a workspace. Refresh first.",
    "Add an In progress group before starting work":
      "Add an In progress group before starting.",
    "Choose a working or completed group for the workspace":
      "Choose a working or terminal group for the workspace.",
    "A previous binding is pending; retry its original target":
      "A previous binding is pending. Retry its original target or cancel it.",
    "Group no longer exists": "The group no longer exists. Refresh first.",
    "Workspace binding is still pending":
      "Workspace binding is pending. Finish or cancel it first.",
    "Start work and bind a workspace first":
      "Start work and bind a workspace first.",
    "Only canceled, unbound drafts can be archived here":
      "Only unbound Canceled drafts can be archived here.",
    "Binding workspace is unavailable":
      "The binding workspace is unavailable. Verify it, then retry or cancel binding.",
    "Workspace is unavailable or archiving":
      "The workspace is unavailable or being archived.",
    "Workspace labels changed; refresh before changing stage":
      "Workspace labels changed; the operation was not applied. Refresh before moving.",
    "Workspace labels changed during synchronization":
      "Workspace labels changed during synchronization. Refresh and verify them.",
    "Label synchronization could not be verified":
      "Label synchronization could not be verified. Refresh and check the result.",
    "Native archive returned no timestamp":
      "The native archive result could not be verified. Open Archive to resolve it.",
    "Native workspace still active after archive response":
      "The workspace remained active after the archive response. Verify its native state.",
    "archive-draft-group-unavailable":
      "The original group type no longer accepts drafts. The archive record is kept.",
    // CUSTOM(archive-task)
    "archive-task-not-finished":
      "Only a Done or Canceled task can be archived. Refresh.",
    "archive-task-workspace-unavailable":
      "The task's workspace is no longer active or is being archived. Refresh.",
    "archive-task-busy":
      "An agent of this task is still running. Archive it once the agent stops.",
    "group-tasks-in-use": "This group still contains tasks. Move them first.",
    "group-default-in-use":
      "This group is a default destination. Change its default group in settings first.",
    "group-default-start-work-invalid":
      "The default Start work group must be an existing In progress group. Choose a different default.",
    "group-default-terminal":
      "The default for unlabeled workspaces cannot be Done or Canceled. Choose a nonterminal default before changing that group's type.",
    "detach-draft-stale":
      "The task changed. Refresh before restoring the draft.",
    "detach-draft-missing":
      "The draft's merge record is no longer present. Refresh first.",
    "detach-draft-id-in-use":
      "Another task uses the original draft ID. Restoration was refused; the merge record is kept.",
    "detach-draft-text-changed":
      "The originally appended text changed or matches more than once. It cannot be removed safely; the merge record is kept.",
    "detach-draft-archived":
      "An archived task cannot restore merged drafts. The merge record is kept.",
    "cancel-binding-missing": "The task has no pending binding.",
    "cancel-binding-changed": "The binding changed. Refresh before canceling.",
    "archive-resolution-stale":
      "The task or archive record changed. Refresh before resolving it.",
    "archive-resolution-unavailable":
      "The task has no unresolved archive outcome.",
    "archive-group-unavailable":
      "The original group was deleted. Restore its configuration before returning the task to it.",
  },
  packages: {
    title: "Packages",
    allPackages: "All packages",
    listColumns: "Columns",
    listSize: "Size",
    listHideDetails: "Hide details",
    backlogView: "Backlog",
    scheduledView: "Scheduled",
    toDo: "To Do",
    moveToDo: "→ To Do",
    moveReady: "▶ Ready to start",
    emptyList: "No tasks",
    columnsView: "Columns",
    packagesView: "Packages",
    noPackage: "No package",
    addToPackage: "Add to package",
    removeFromPackage: "Remove from package",
    askPmToGroup: "Ask the PM to group",
    searchOrCreate: "Search or create a package…",
    createPackage: 'Create package "{name}"',
    selected: "{count} tickets selected",
    clear: "Clear",
    adjust: "Adjust",
    undo: "Undo",
    added: "{count} tickets in {name}",
    adjustTitle: "Adjust package",
    name: "Name",
    color: "Color",
    triggerNight: "Nightly",
    triggerClose: "On close",
    runGate: "Run gate now",
    closePackage: "Close package",
    detailTitle: "Package",
    progress: "{merged} of {total} merged",
    gateNone: "No gate run",
    gateNotConfigured: "Not configured",
    gateRunning: "Gate running",
    gatePassed: "Gate passed",
    gateFailed: "Gate failed",
    gateMissingDeps: "Gate missing dependencies",
    gateError: "Gate error",
    suspect: "Suspect",
    tickets: "Tickets",
    runs: "Gate runs",
    noRuns: "No gate run yet.",
    noTickets: "No tickets in this package.",
    noPackages: "No package yet. Select tickets and choose Add to package.",
    tier: { restricted: "Restricted", gate: "Gate", full: "Full" },
    mergeOrder: "Merge order",
    notMerged: "Not merged yet",
    gateOutput: "Output",
    everyMerges: "Every N merges",
    branch: "Integration branch",
    branchHint:
      "Optional. This package's next merges go to this branch, and it merges into the base when the package closes. Tickets already merged stay in the base.",
    branchPlaceholder: "e.g. pkg/auth",
    proposeClose: "Propose closing",
    proposedClose: "Asked the PM to propose closing this package.",
    gateAfterMerge: "Gate after this merge",
    gatePending: "Not run yet",
    mergeTarget: "Merged into",
    dropToPackage: "Drop to add to {name}",
    save: "Save",
    cancel: "Cancel",
    menu: "More actions",
    tabs: { summary: "Summary", tickets: "Tickets", gate: "Gate history" },
    statusOpen: "Open",
    statusClosed: "Closed",
    lastGate: "Last gate",
    gateConfig: "Gate setup",
    gateCommand: "Command",
    env: "Env",
    envNone: "none",
    trigger: "Runs",
    triggerNone: "Only by hand",
    groupGate: "Gate",
    groupClose: "Closing",
    hints: {
      runGate:
        "Runs the whole package's test (typecheck + tests) on the integrated code now.",
      adjust:
        "Changes the name, integration branch and when the gate runs (nightly, on close).",
      proposeClose: "Creates a card in Decisões asking for the ok to close.",
      closePackage: "Closes now and runs the gate. No confirmation.",
    },
  },
  bootErrors: {
    "invalid-storage-data":
      "Saved Workboard data cannot be parsed. Contact a maintainer to repair it; automatic retries have stopped.",
    "unsupported-storage-version":
      "The saved data version isn't recognized; automatic retries have stopped. Contact a maintainer about the stored data.",
  },
  confirmArchived: "Confirm archived",
  confirmArchivedConfirm:
    "Confirm “{name}” is actually archived? This keeps the archive record; the task stays on this page.",
  restoreTask: "Restore to board",
  restoreTaskConfirm:
    "Restore “{name}” to the board? This clears the archive record and returns the task to its group. It does not restore the native workspace or directory.",
  cancelBinding: "Cancel binding",
  cancelBindingConfirm:
    "Cancel the binding for “{name}”? The previous create-or-link operation did not finish; canceling lets you choose another action. Any created or linked workspace is kept.",
  cancelBindingBusy:
    "The binding operation is still running. Try again shortly.",
};

export const strings = (language: Language) => (language === "en" ? en : zh);
export function groupTitle(
  group: Group,
  t: ReturnType<typeof strings>,
): string {
  if (group.id === "to-do" && group.name === "To Do") return t.packages.toDo;
  return group.name ?? t.stages[group.kind];
}
export function stageTitle(
  stage: string,
  groups: readonly Group[],
  t: ReturnType<typeof strings>,
): string {
  if (stage === "conflict") return t.conflict;
  const group = groups.find((group) => group.id === stage);
  return group ? groupTitle(group, t) : stage;
}
