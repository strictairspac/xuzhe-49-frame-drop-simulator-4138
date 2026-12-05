import type { Field, Item } from '../core/types'

export const fields: Field[] = [
  {"key": "frame", "label": "帧序号", "type": "number", "unit": "", "min": 1, "max": 1000, "step": 1},
  {"key": "script", "label": "脚本占用", "type": "number", "unit": "ms", "min": 0, "max": 200, "step": 0.1},
  {"key": "style", "label": "样式／布局占用", "type": "number", "unit": "ms", "min": 0, "max": 200, "step": 0.1},
  {"key": "paint", "label": "绘制／提交占用", "type": "number", "unit": "ms", "min": 0, "max": 200, "step": 0.1},
]

export const seedRecords: Item[] = [
  {"id": "FR01", "name": "目录入场", "group": "启动", "values": {"frame": 1, "script": 3.2, "style": 1.3, "paint": 2.3}, "note": "入场回调更新标题和导航焦点。"},
  {"id": "FR02", "name": "首行预览", "group": "滚动", "values": {"frame": 2, "script": 3.7, "style": 2.0, "paint": 2.1}, "note": "单行位移响应，尚未解码全尺寸图。"},
  {"id": "FR03", "name": "缩略图首批解码", "group": "滚动", "values": {"frame": 3, "script": 10.4, "style": 2.8, "paint": 2.0}, "note": "同一个任务里更新 6 张缩略图。"},
  {"id": "FR04", "name": "轮播位尺寸重排", "group": "滚动", "values": {"frame": 4, "script": 9.0, "style": 4.3, "paint": 3.1}, "note": "脚本读取布局后紧接写入轮播位尺寸。"},
  {"id": "FR05", "name": "滚动惯性采样", "group": "滚动", "values": {"frame": 5, "script": 4.1, "style": 2.1, "paint": 3.3}, "note": "轻量布局与位移提交。"},
  {"id": "FR06", "name": "末尾阴影绘制", "group": "收尾", "values": {"frame": 6, "script": 3.0, "style": 1.0, "paint": 5.1}, "note": "栏目底部的阴影重新栅格化。"},
  {"id": "FR07", "name": "重置悬浮标签", "group": "收尾", "values": {"frame": 7, "script": 2.0, "style": 1.0, "paint": 2.4}, "note": "交互结束后回到普通标签。"},
  {"id": "FR08", "name": "结束曝光回调", "group": "收尾", "values": {"frame": 8, "script": 2.3, "style": 1.0, "paint": 1.3}, "note": "记录一笔可见项目。"},
]
