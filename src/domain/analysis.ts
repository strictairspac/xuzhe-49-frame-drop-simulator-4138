import type { Finding, Item, Parameters, PlotBlock, Result } from '../core/types'

const milliseconds = (value: number) => `${Number(value.toFixed(2))} ms`

export function evaluate(items: Item[], p: Parameters): Result {
  const hz = Number(p.hz)
  const multiplier = Number(p.slowdown)
  const overhead = Number(p.overhead)
  const timetable = items.map(item => {
    const work = [Number(item.values.script), Number(item.values.style), Number(item.values.paint)]
    return { item, frame: Number(item.values.frame), work, duration: work.reduce((sum, value) => sum + value, 0) * multiplier + overhead }
  }).sort((a, b) => a.frame - b.frame)
  const plot: Result['plot'] = { title: '主线程与错过的刷新拍', unit: 'ms', variant: 'range', marks: [] }
  if (!(Number.isFinite(hz + multiplier + overhead) && hz > 0 && multiplier > 0 && overhead >= 0)) {
    return { headline: '请核对刷新口径', summary: '刷新频率和倍率须大于零，提交余量不得为负。', metrics: [], findings: [], plot }
  }
  if (timetable.some(({ frame, work }, index) => !Number.isInteger(frame) || frame < 1
    || frame === timetable[index - 1]?.frame || !work.every(value => Number.isFinite(value) && value >= 0))) {
    return { headline: '请核对逐帧样本', summary: '每笔须有唯一整数帧序号，三类主线程耗时均须非负。', metrics: [], findings: [], plot }
  }

  const interval = 1000 / hz
  const findings: Finding[] = []
  const blocks: PlotBlock[] = []
  const presented = new Set<number>()
  let nextFree = 0
  let totalDelay = 0
  let obsolete = 0
  const firstFrame = timetable[0]?.frame ?? 1
  const lastInput = timetable.at(-1)?.frame ?? 0
  let lastPresented = 0
  const knownFrames = new Set(timetable.map(entry => entry.frame))
  for (const [index, entry] of timetable.entries()) {
    const release = (entry.frame - 1) * interval
    const start = Math.max(release, nextFree)
    const waiting = start - release
    const finish = start + entry.duration
    nextFree = finish
    const display = Math.ceil(finish / interval - 1e-9)
    const present = Math.max(entry.frame, display)
    const delay = (present - entry.frame) * interval
    lastPresented = Math.max(lastPresented, present)
    const merged = presented.has(present)
    if (merged) obsolete++
    presented.add(present)
    totalDelay += delay
    const aspects = ['脚本', '布局', '绘制']
    const dominant = aspects[entry.work.indexOf(Math.max(...entry.work))]
    findings.push({
      id: entry.item.id, title: entry.item.name, value: delay ? `晚 ${present - entry.frame} 拍` : '按时呈现',
      detail: `主线程 ${milliseconds(entry.duration)}，队列等待 ${milliseconds(waiting)}，主要耗时项：${dominant}。${merged ? '该拍有多笔主线程任务完成，统一呈现最后的状态。' : ''}`,
      tone: delay ? 'warn' : 'good',
    })
    plot.marks.push({ label: entry.item.name, value: entry.duration, limit: interval, group: entry.item.group })
    blocks.push({ x: start, y: index * 18 + 2, width: Math.max(0.12, entry.duration), height: 13, label: entry.item.name, tone: delay ? 'warn' : 'good' })
  }

  let missed = 0
  let longest = 0
  let current = 0
  for (let tick = firstFrame; tick <= lastPresented; tick++) {
    const expected = knownFrames.has(tick) || tick > lastInput
    if (expected && !presented.has(tick)) {
      missed++
      current++
      longest = Math.max(longest, current)
      blocks.push({ x: (tick - 1) * interval, y: timetable.length * 18 + 2, width: interval, height: 13, tone: 'warn' })
    } else {
      current = 0
    }
  }

  return {
    headline: !timetable.length ? '等待逐帧样本' : longest ? `掉帧 ${missed} 拍 · 最长连续 ${longest} 拍` : '采样区间没有漏刷新',
    summary: `屏幕刷新预算为 ${milliseconds(interval)}。主线程条带按实际开工时间摆放，末行标出没有新结果可刷的刻度；记录本身缺失的刻度跳过。`,
    metrics: [
      { label: '掉帧刻度', value: `${missed} 拍`, detail: `最长连掉 ${longest} 拍` },
      { label: '累计延迟', value: milliseconds(totalDelay), detail: '逐条任务名义展示时刻与实际拍之差的和' },
      { label: '同拍合并', value: `${obsolete} 笔`, detail: '同一刷新拍只呈现其中最新的一次状态' },
    ],
    findings,
    plot: { ...plot, layout: { width: Math.max(1, lastPresented * interval), height: (timetable.length + 1) * 18, blocks } },
  }
}
