import type { Field, Scenario } from '../core/types'

export const controls: Field[] = [
  {"key": "hz", "label": "屏幕刷新频率", "type": "number", "unit": "Hz", "min": 1, "max": 360, "step": 1},
  {"key": "slowdown", "label": "主线程耗时倍率", "type": "number", "unit": "×", "min": 0.1, "max": 10, "step": 0.1},
  {"key": "overhead", "label": "固定提交余量", "type": "number", "unit": "ms", "min": 0, "max": 20, "step": 0.1},
]

export const scenarios: Scenario[] = [
  {"name": "展柜 60 Hz", "description": "按原记录回放常规展柜，预留 0.2 ms 提交余量。", "values": {"hz": 60, "slowdown": 1, "overhead": 0.2}},
  {"name": "试装 120 Hz", "description": "相同任务在高刷新频率下重放，观察累积积压和失帧。", "values": {"hz": 120, "slowdown": 1, "overhead": 0.2}},
  {"name": "慢机压力回放", "description": "仍按 60 Hz，将采样耗时放大为 1.8 倍并保留提交余量。", "values": {"hz": 60, "slowdown": 1.8, "overhead": 0.2}},
]
