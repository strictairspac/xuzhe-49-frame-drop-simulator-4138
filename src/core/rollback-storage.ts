import { meta } from './workspace'
import type { RollbackState } from '../domain/rollback'

const key = meta.slug + ':rollback:v1'

export function readRollback(): RollbackState | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!data || typeof data !== 'object') return
    if (!Array.isArray(data.beats) || !Array.isArray(data.samples) || !Array.isArray(data.handoffs)) return
    if (typeof data.subject !== 'string' || !data.openedAt) return
    return data as RollbackState
  } catch {
    return undefined
  }
}

export function writeRollback(state: RollbackState) {
  try {
    localStorage.setItem(key, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存复盘状态，请释放存储空间后重试，或先导出交接依据。'
  }
}
