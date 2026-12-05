import { defineStore } from 'pinia'
import { shallowRef } from 'vue'
import { readRollback, writeRollback } from './core/rollback-storage'
import {
  assess,
  createRollbackState,
  decideRelease as applyRelease,
  issueWithdrawalOrder,
  recordDisplay as applyDisplay,
  retrySample as applyRetry,
  saveHandoff as applyHandoff,
} from './domain/rollback'
import type { ActionResult, Basis, OrderResult, ReleaseAction, RollbackState } from './domain/rollback'

export type OrderResponse = OrderResult & { error: string }

export function createRollbackWorkspace() {
  const stored = readRollback()
  let current: RollbackState = stored ?? createRollbackState()
  if (!stored) writeRollback(current)
  const observers = new Set<() => void>()

  function commit(next: RollbackState) {
    const error = writeRollback(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  /** 每个动作都写明成功信息或失败原因，页面统一用 feedback 区展示。 */
  function perform(run: (state: RollbackState) => ActionResult, fallback: string) {
    const outcome = run(current)
    return commit(outcome.state) || outcome.message || fallback
  }

  function performOrder(run: (state: RollbackState) => OrderResult): OrderResponse {
    const outcome = run(current)
    return { ...outcome, error: commit(outcome.state) }
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    basis: (): Basis => assess(current),
    recordDisplay(tick: number, presented: boolean) {
      return perform(state => applyDisplay(state, tick, presented), `第 ${tick} 拍显示记录已更新。`)
    },
    issueOrder() {
      return performOrder(state => issueWithdrawalOrder(state))
    },
    retrySample() {
      return performOrder(state => applyRetry(state))
    },
    decideRelease(action: ReleaseAction, note: string) {
      return perform(state => applyRelease(state, action, note), '已记录发版动作。')
    },
    saveHandoff(note: string) {
      return perform(state => applyHandoff(state, note), '已保存交接依据。')
    },
    reset() {
      return commit(createRollbackState()) || '已重置为本轮滚动动效复盘样例。'
    },
  }
}

export const rollbackWorkspace = createRollbackWorkspace()

export const useRollback = defineStore('rollback', () => {
  const state = shallowRef(rollbackWorkspace.state())
  rollbackWorkspace.subscribe(() => { state.value = rollbackWorkspace.state() })
  return { state }
})
