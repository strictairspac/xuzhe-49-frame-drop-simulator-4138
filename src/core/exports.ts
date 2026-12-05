import type { Handoff, Snapshot } from './types'
import type { HandoffRecord } from '../domain/rollback'
import { meta } from './workspace'

export function exportHandoff(run: Snapshot, handoff?: Handoff) {
  const text = JSON.stringify({ workspace: meta.title, run, handoff: handoff ?? null }, null, 2)
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }))
  const anchor = Object.assign(document.createElement('a'), {
    href: url,
    download: meta.slug + '-' + run.id.slice(0, 8) + '.json',
  })
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function exportRollbackHandoff(record: HandoffRecord) {
  const text = JSON.stringify({ workspace: meta.title, rollback: record }, null, 2)
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }))
  const anchor = Object.assign(document.createElement('a'), {
    href: url,
    download: meta.slug + '-rollback-' + record.id.slice(-8) + '.json',
  })
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
