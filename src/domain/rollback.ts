// 滚动动效复盘与撤回单：只以"显示记录"作为上屏证据的逐拍判定。
// 纯函数集中在这里，页面和存储层只负责触发动作与展示。
//
// 业务约束：
// - 每拍完工（主线程任务完成）不等于上屏；显示记录到达且证明已上屏，才算该拍"出新画面"。
// - 显示记录未到期间该拍记为"待证"，既不算刷新，也不能当成已证实掉帧。
// - 同一拍完工多帧最多只算一次刷新（刷新拍数按拍计，不按完工帧数计）。
// - 连续三拍已证实没有新画面才撤滚动动效并下撤回单；待证拍会打断"已证实"连续计数。
// - 赶发版可临时关动效放行或暂缓整版；交接依据冻结当时证据，临时关停只是放行缓解。
// - 若已经发版，重试补样沿用既有撤回单，不重复下单。

export type DisplayRecord = {
  /** 显示记录是否证明该拍已上屏。 */
  presented: boolean
  /** 显示记录到达复盘台的时间（可晚于该拍）。 */
  arrivedAt: string
  /** 由页面补登的晚到记录。 */
  late?: boolean
}

export type Beat = {
  /** 刷新拍序号，从 1 开始。 */
  tick: number
  /** 本拍完工的帧数；同拍多帧最多只形成一次刷新。 */
  completions: number
  /** null 表示显示记录还没到（待证）。 */
  display: DisplayRecord | null
  note?: string
}

export type BeatStatus = 'refreshed' | 'missed' | 'pending'

export type BeatAssessment = {
  tick: number
  completions: number
  status: BeatStatus
  /** 本拍计入的刷新次数：刷新拍为 1，其余为 0。 */
  refreshes: 0 | 1
}

export type Basis = {
  at: string
  beats: BeatAssessment[]
  confirmedMissedTicks: number[]
  pendingTicks: number[]
  /** 已证实连续漏刷的最长拍数，待证拍打断连续计数。 */
  longestMissedRun: number
  /** 刷新拍数（每拍最多一次）。 */
  refreshCount: number
  /** 完工多帧但只计一次刷新的拍号。 */
  mergedTicks: number[]
  /** 是否达到"连续三拍没出新画面"。 */
  shouldWithdraw: boolean
}

export type ReleaseAction = 'animation-off' | 'hold'

export type ReleaseRecord = {
  action: ReleaseAction
  at: string
  note: string
  /** 决定发版动作当时冻结的依据，不随后续晚到记录改写。 */
  basis: Basis
}

export type WithdrawalOrder = {
  id: string
  at: string
  subject: string
  reason: string
  /** 下单当时冻结的依据。 */
  basis: Basis
}

export type SampleAttempt = {
  id: string
  at: string
  message: string
  basis: Basis
}

export type HandoffRecord = {
  id: string
  at: string
  note: string
  /** 交接当时冻结的依据。 */
  basis: Basis
  release: ReleaseRecord | null
  order: WithdrawalOrder | null
}

export type RollbackState = {
  subject: string
  name: string
  beats: Beat[]
  release: ReleaseRecord | null
  order: WithdrawalOrder | null
  samples: SampleAttempt[]
  handoffs: HandoffRecord[]
  /** 演示数据装载时间。 */
  openedAt: string
}

export type ActionResult = {
  state: RollbackState
  message: string
}

export type OrderResult = ActionResult & {
  basis: Basis
  order: WithdrawalOrder | null
  created: boolean
}

const stamp = () => new Date().toISOString()
const uid = (prefix: string) => {
  const random = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  return `${prefix}-${random}`
}

/** 演示场景：前两拍已证实漏刷；第三拍两帧完工但显示记录还没到。 */
export function createRollbackState(now = stamp()): RollbackState {
  return {
    subject: '工作台滚动动效',
    name: '目录横滑滚动动效复盘',
    openedAt: now,
    beats: [
      { tick: 1, completions: 1, display: { presented: false, arrivedAt: now }, note: '前一拍完工后没有新画面，显示记录证明未上屏。' },
      { tick: 2, completions: 0, display: { presented: false, arrivedAt: now }, note: '第二拍仍没有新画面。' },
      { tick: 3, completions: 2, display: null, note: '本拍两帧完工，显示记录还没到；同拍完工的两帧最多算一次刷新。' },
    ],
    release: null,
    order: null,
    samples: [],
    handoffs: [],
  }
}

export function beatStatus(beat: Beat): BeatStatus {
  if (!beat.display) return 'pending'
  return beat.display.presented ? 'refreshed' : 'missed'
}

/** 依据只从显示记录推导；完工帧数只参与"同拍合并"说明，不产生额外刷新。 */
export function assess(state: RollbackState, at = stamp()): Basis {
  const ordered = [...state.beats].sort((a, b) => a.tick - b.tick)
  const beats: BeatAssessment[] = ordered.map(beat => {
    const status = beatStatus(beat)
    return {
      tick: beat.tick,
      completions: beat.completions,
      status,
      refreshes: status === 'refreshed' ? 1 : 0,
    }
  })
  const confirmedMissedTicks = beats.filter(beat => beat.status === 'missed').map(beat => beat.tick)
  const pendingTicks = beats.filter(beat => beat.status === 'pending').map(beat => beat.tick)
  const mergedTicks = beats.filter(beat => beat.status === 'refreshed' && beat.completions > 1).map(beat => beat.tick)
  let longestMissedRun = 0
  let currentRun = 0
  for (const beat of beats) {
    if (beat.status === 'missed') {
      currentRun += 1
      longestMissedRun = Math.max(longestMissedRun, currentRun)
    } else {
      // 待证拍和刷新拍都会打断"已证实"连续计数，未知不能算作掉帧。
      currentRun = 0
    }
  }
  return {
    at,
    beats,
    confirmedMissedTicks,
    pendingTicks,
    longestMissedRun,
    refreshCount: beats.reduce((sum, beat) => sum + beat.refreshes, 0),
    mergedTicks,
    shouldWithdraw: longestMissedRun >= 3,
  }
}

/** 把连续拍号压成 1–2 这种区间写法。 */
export function tickRanges(ticks: number[]): string {
  if (!ticks.length) return '无'
  const ranges: string[] = []
  let start = ticks[0]
  let previous = ticks[0]
  for (const tick of ticks.slice(1)) {
    if (tick === previous + 1) {
      previous = tick
      continue
    }
    ranges.push(start === previous ? `第 ${start} 拍` : `第 ${start}–${previous} 拍`)
    start = tick
    previous = tick
  }
  ranges.push(start === previous ? `第 ${start} 拍` : `第 ${start}–${previous} 拍`)
  return ranges.join('、')
}

/** 交接/凭证上展示的当时依据，明确区分已证实漏刷、待证与临时关停。 */
export function basisSummary(basis: Basis): string {
  const parts = [
    `已证实漏刷 ${basis.confirmedMissedTicks.length} 拍（${tickRanges(basis.confirmedMissedTicks)}），最长连续 ${basis.longestMissedRun} 拍`,
    basis.pendingTicks.length
      ? `待证 ${basis.pendingTicks.length} 拍（${tickRanges(basis.pendingTicks)}；显示记录未到，不计作已证实掉帧）`
      : '没有待证拍',
    `刷新 ${basis.refreshCount} 次${basis.mergedTicks.length ? `（${tickRanges(basis.mergedTicks)} 同拍多帧完工只计一次刷新）` : ''}`,
  ]
  return parts.join('；') + '。'
}

export function releaseSummary(release: ReleaseRecord | null): string {
  if (!release) return '尚未记录发版动作。'
  if (release.action === 'animation-off') return '临时关动效放行（放行缓解，不等同已证实掉帧）。'
  return '暂缓整版（等显示记录补齐后再交接）。'
}

function replaceBeat(state: RollbackState, tick: number, display: DisplayRecord): RollbackState {
  return {
    ...state,
    beats: state.beats.map(beat => beat.tick === tick ? { ...beat, display } : beat),
  }
}

/** 补登（通常为晚到的）显示记录。晚到记录才构成该拍的上屏证据。 */
export function recordDisplay(state: RollbackState, tick: number, presented: boolean, at = stamp()): ActionResult {
  const beat = state.beats.find(item => item.tick === tick)
  if (!beat) return { state, message: `找不到第 ${tick} 拍。` }
  const display: DisplayRecord = { presented, arrivedAt: at, late: beat.display === null }
  const next = replaceBeat(state, tick, display)
  const basis = assess(next, at)
  const verdict = presented
    ? `第 ${tick} 拍显示记录证明已上屏，本拍计 1 次刷新${beat.completions > 1 ? `（${beat.completions} 帧同拍完工仍只算一次）` : ''}。`
    : `第 ${tick} 拍显示记录证明未上屏，本拍已证实漏刷。`
  const withdraw = presented ? (basis.shouldWithdraw ? `已证实连续漏刷 ${basis.longestMissedRun} 拍，应下撤回单。` : `已证实连续漏刷 ${basis.longestMissedRun} 拍，未达三拍。`) : ''
  return { state: next, message: verdict + withdraw }
}

/**
 * 补样：把当前证据重新判一遍并留档。
 * 撤回单按复盘对象幂等：已有单不重复下，重试补样沿用原单；发版动作不额外改写单据。
 */
export function ensureWithdrawalOrder(state: RollbackState, at = stamp()): OrderResult {
  const basis = assess(state, at)
  if (state.order) {
    return { state, basis, order: state.order, created: false, message: `撤回单 ${state.order.id} 已存在，不重复下单。` }
  }
  if (!basis.shouldWithdraw) {
    return { state, basis, order: null, created: false, message: `已证实连续漏刷 ${basis.longestMissedRun} 拍，未达三拍，暂不下撤回单。` }
  }
  const order: WithdrawalOrder = {
    id: uid('WD'),
    at,
    subject: state.subject,
    reason: `连续 ${basis.longestMissedRun} 拍没有已证实的新画面，按三拍规则撤回滚动动效。`,
    basis,
  }
  return {
    state: { ...state, order },
    basis,
    order,
    created: true,
    message: `已下撤回单 ${order.id}（连续 ${basis.longestMissedRun} 拍已证实漏刷）。`,
  }
}

export function issueWithdrawalOrder(state: RollbackState, at = stamp()): OrderResult {
  return ensureWithdrawalOrder(state, at)
}

/**
 * 重试补样：复核当前证据并留档。
 * 补样只更新依据与补样记录，不借重试新开撤回单；已有撤回单沿用原单，不重复下单。
 */
export function retrySample(state: RollbackState, at = stamp()): OrderResult {
  const basis = assess(state, at)
  const order = state.order
  const message = order
    ? `撤回单 ${order.id} 已存在，重试补样不重复下单。`
    : basis.shouldWithdraw
      ? `已证实连续漏刷 ${basis.longestMissedRun} 拍；补样只更新依据，撤回单需在复盘台确认后单独下。`
      : `已证实连续漏刷 ${basis.longestMissedRun} 拍，未达三拍；补样只刷新依据。`
  const sample: SampleAttempt = {
    id: uid('S'),
    at,
    basis,
    message,
  }
  return {
    state: { ...state, samples: [sample, ...state.samples] },
    basis,
    order,
    created: false,
    message,
  }
}

/** 记录发版动作；依据按当时的显示记录冻结，临时关停必须与"已证实掉帧"分开。 */
export function decideRelease(state: RollbackState, action: ReleaseAction, note: string, at = stamp()): ActionResult {
  const basis = assess(state, at)
  const release: ReleaseRecord = {
    action,
    at,
    note: note.trim(),
    basis,
  }
  const message = action === 'animation-off'
    ? '已记录临时关动效放行：这是放行缓解，不等同已证实掉帧；后续补样不重复下撤回单。'
    : '已记录暂缓整版：先等显示记录补齐，再按当时依据交接。'
  return { state: { ...state, release }, message }
}

/** 保存交接依据：冻结当前显示记录、判定、发版动作与撤回单。 */
export function saveHandoff(state: RollbackState, note = '', at = stamp()): ActionResult {
  const basis = assess(state, at)
  const record: HandoffRecord = {
    id: uid('H'),
    at,
    note: note.trim() || '按当时显示记录与判定保存交接依据。',
    basis,
    release: state.release,
    order: state.order,
  }
  return {
    state: { ...state, handoffs: [record, ...state.handoffs] },
    message: '已保存交接依据：当时的漏刷、待证、刷新计数与发版动作一并冻结。',
  }
}
