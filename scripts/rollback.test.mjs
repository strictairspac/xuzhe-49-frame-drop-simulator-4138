// 滚动动效撤回规则验证：用 Vite 的 SSR 模块加载直接执行 TS 领域逻辑。
// 运行：node --test scripts/rollback.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const vite = await createServer({
  root: new URL('..', import.meta.url).pathname,
  server: { middlewareMode: true },
  logLevel: 'silent',
  appType: 'custom',
})

const domain = await vite.ssrLoadModule('/src/domain/rollback.ts')

test.after(async () => {
  await vite.close()
})

test('样例：前两拍已证实漏刷，第三拍两帧完工但显示记录未到时记为待证', () => {
  const state = domain.createRollbackState('2026-12-05T00:00:00.000Z')
  const basis = domain.assess(state)
  assert.deepEqual(basis.confirmedMissedTicks, [1, 2])
  assert.deepEqual(basis.pendingTicks, [3])
  assert.equal(basis.shouldWithdraw, false, '待证拍不能当成已证实掉帧')
  assert.equal(basis.beats.find(b => b.tick === 3).refreshes, 0)
})

test('同拍完工的两帧最多算一次刷新', () => {
  const state = domain.createRollbackState()
  assert.equal(state.beats.find(b => b.tick === 3).completions, 2)
  const basis = domain.assess(state)
  assert.equal(basis.beats.find(b => b.tick === 3).refreshes, 0, '显示记录未到，先不计刷新')
  // 显示记录证明第 3 拍上屏后，两帧同拍完工也只计一次刷新
  const shown = domain.recordDisplay(state, 3, true).state
  const after = domain.assess(shown)
  assert.equal(after.beats.find(b => b.tick === 3).refreshes, 1)
  assert.equal(after.refreshCount, 1)
  assert.deepEqual(after.mergedTicks, [3])
  assert.equal(after.confirmedMissedTicks.length, 2, '两帧完工没有额外补出第 3 拍以外的刷新')
})

test('晚到显示记录证明第三拍上屏：证据到达后不再有三拍连续漏刷', () => {
  const state = domain.createRollbackState()
  const result = domain.recordDisplay(state, 3, true, '2026-12-05T00:05:00.000Z')
  const basis = domain.assess(result.state)
  assert.deepEqual(basis.confirmedMissedTicks, [1, 2])
  assert.deepEqual(basis.pendingTicks, [])
  assert.equal(basis.beats.find(b => b.tick === 3).refreshes, 1)
  assert.equal(basis.longestMissedRun, 2)
  assert.equal(basis.shouldWithdraw, false)
})

test('晚到显示记录证明第三拍未上屏：连续三拍成立，下撤回单', () => {
  const state = domain.createRollbackState()
  const updated = domain.recordDisplay(state, 3, false, '2026-12-05T00:05:00.000Z').state
  const basis = domain.assess(updated)
  assert.deepEqual(basis.confirmedMissedTicks, [1, 2, 3])
  assert.equal(basis.longestMissedRun, 3)
  assert.equal(basis.shouldWithdraw, true)
  const order = domain.issueWithdrawalOrder(updated)
  assert.equal(order.created, true)
  assert.ok(order.order)
})

test('重复下撤回单不会重复：已有单时沿用原单', () => {
  const state = domain.createRollbackState()
  const miss = domain.recordDisplay(state, 3, false).state
  const first = domain.issueWithdrawalOrder(miss)
  const second = domain.issueWithdrawalOrder(first.state)
  assert.equal(second.created, false)
  assert.equal(second.order.id, first.order.id)
  assert.equal(second.state.order.id, first.order.id)
})

test('若已经发版（临时关动效），重试补样不重复下撤回单', () => {
  let state = domain.recordDisplay(domain.createRollbackState(), 3, false).state
  const first = domain.issueWithdrawalOrder(state)
  state = domain.decideRelease(first.state, 'animation-off', '赶发版先关动效放行').state
  const retry = domain.retrySample(state)
  assert.equal(retry.created, false)
  assert.equal(retry.order.id, first.order.id, '重试补样沿用既有撤回单')
  assert.equal(retry.state.samples.length, 1)
  assert.equal(retry.state.release.action, 'animation-off')
  assert.ok(retry.state.release.basis.confirmedMissedTicks.includes(3), '发版依据冻结当时的显示记录')
  // 已发版后重复补样也不会凭空下单；若有原单仍沿用原单
  const second = domain.retrySample(retry.state)
  assert.equal(second.created, false)
  assert.equal(second.order.id, first.order.id)
  assert.equal(second.state.samples.length, 2)
})

test('已发版但尚未下撤回单时，重试补样不借补样新开撤回单', () => {
  let state = domain.recordDisplay(domain.createRollbackState(), 3, false).state
  state = domain.decideRelease(state, 'animation-off', '先关动效放行').state
  const retry = domain.retrySample(state)
  assert.equal(retry.created, false)
  assert.equal(retry.order, null)
  assert.equal(retry.state.order, null)
  assert.equal(retry.state.samples.length, 1)
  assert.match(retry.message, /补样只更新依据/)
})

test('未发版时补样也只留档，撤回单仍由单独的下单动作签发', () => {
  let state = domain.recordDisplay(domain.createRollbackState(), 3, false).state
  const retry = domain.retrySample(state)
  assert.equal(retry.created, false)
  assert.equal(retry.state.order, null)
  assert.equal(retry.state.samples.length, 1)
  const order = domain.issueWithdrawalOrder(retry.state)
  assert.equal(order.created, true)
  assert.equal(order.state.samples.length, 1, '补样记录保留下单前依据')
})

test('临时关停不被当成已证实掉帧：交接依据分别记录放行动作与已证实漏刷', () => {
  const state = domain.createRollbackState()
  const basis = domain.assess(state)
  const handoff = domain.saveHandoff(state, '第三拍显示记录未到，先按两拍已证实漏刷交接').state
  const record = handoff.handoffs[0]
  assert.equal(record.basis.longestMissedRun, 2)
  assert.deepEqual(record.basis.pendingTicks, [3])
  assert.equal(record.release, null)
  assert.equal(domain.releaseSummary(null).includes('临时关动效'), false)
  // 依据文案明确区分待证与已证实
  const text = domain.basisSummary(basis)
  assert.ok(text.includes('待证'))
  assert.ok(text.includes('最长连续 2 拍'))
})

test('交接依据冻结：晚到记录到达后，旧交接仍保留当时的判定', () => {
  const state = domain.createRollbackState()
  const handoff = domain.saveHandoff(state).state
  const updated = domain.recordDisplay(handoff, 3, true).state
  assert.deepEqual(updated.handoffs[0].basis.pendingTicks, [3])
  assert.deepEqual(updated.handoffs[0].basis.confirmedMissedTicks, [1, 2])
  assert.deepEqual(domain.assess(updated).pendingTicks, [])
})
