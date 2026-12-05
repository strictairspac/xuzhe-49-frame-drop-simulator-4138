<script setup lang="ts">
import { computed, ref } from 'vue'
import { exportRollbackHandoff } from '../core/exports'
import { modules, rowTime } from '../core/workspace'
import { assess, basisSummary, beatStatus, releaseSummary, tickRanges } from '../domain/rollback'
import { rollbackWorkspace, useRollback } from '../rollback-store'
import { useWorkspace } from '../store'
import SectionHead from '../components/SectionHead.vue'

const app = useRollback()
const workspaceApp = useWorkspace()
const visitor = computed(() => workspaceApp.state.role === 'reader')
const feedback = ref('')
const handoffNote = ref('')
const releaseNote = ref('')
const selectedHandoff = ref('')
const basis = computed(() => assess(app.state))
const beats = computed(() => [...app.state.beats].sort((a, b) => a.tick - b.tick))
const selected = computed(() => app.state.handoffs.find(row => row.id === selectedHandoff.value) ?? app.state.handoffs[0])
const statusLabel = { refreshed: '已上屏', missed: '已证实漏刷', pending: '待证 · 显示记录未到' } as const
const statusTone = { refreshed: 'good', missed: 'warn', pending: 'neutral' } as const

function mark(tick: number, presented: boolean) {
  feedback.value = rollbackWorkspace.recordDisplay(tick, presented)
}
function issueOrder() {
  const result = rollbackWorkspace.issueOrder()
  feedback.value = result.error || result.message
}
function retrySample() {
  const result = rollbackWorkspace.retrySample()
  feedback.value = result.error || result.message
}
function decide(action: 'animation-off' | 'hold') {
  feedback.value = rollbackWorkspace.decideRelease(action, releaseNote.value)
  releaseNote.value = ''
}
function saveHandoff() {
  feedback.value = rollbackWorkspace.saveHandoff(handoffNote.value)
  handoffNote.value = ''
}
function reset() {
  feedback.value = rollbackWorkspace.reset()
  selectedHandoff.value = ''
}
</script>

<template>
  <main>
    <SectionHead :title="modules[4]" hint="滚动动效复盘：只有显示记录证明的刷新才算新画面；连续三拍已证实没有新画面才下撤回单。">
      <AppButton :disabled="visitor" @click="reset">重置样例</AppButton>
    </SectionHead>

    <section class="panel rollback-rule" data-testid="rollback-verdict">
      <div class="actions">
        <h2>{{ basis.shouldWithdraw ? '已证实连续三拍没有新画面，应撤回动效' : '尚未达到撤回条件' }}</h2>
        <StatusPill :tone="basis.shouldWithdraw ? 'warn' : 'good'">{{ basis.shouldWithdraw ? '建议撤回' : '继续复盘' }}</StatusPill>
        <StatusPill v-if="basis.pendingTicks.length" tone="neutral">待证 {{ basis.pendingTicks.length }} 拍</StatusPill>
      </div>
      <p>{{ basisSummary(basis) }}</p>
      <dl class="metrics">
        <div class="metric"><dt>刷新拍数</dt><dd><strong>{{ basis.refreshCount }}</strong><small>同拍完工多帧最多算一次刷新</small></dd></div>
        <div class="metric"><dt>已证实漏刷</dt><dd><strong>{{ basis.confirmedMissedTicks.length }}</strong><small>{{ tickRanges(basis.confirmedMissedTicks) }}</small></dd></div>
        <div class="metric"><dt>最长连续漏刷</dt><dd><strong>{{ basis.longestMissedRun }}</strong><small>待证拍不计入连续掉帧</small></dd></div>
        <div class="metric"><dt>发版动作</dt><dd><strong>{{ app.state.release ? (app.state.release.action === 'animation-off' ? '临时关动效' : '暂缓整版') : '未记录' }}</strong><small>{{ releaseSummary(app.state.release) }}</small></dd></div>
      </dl>
    </section>

    <section class="panel rollback-beats">
      <div class="actions"><h2>逐拍判定</h2><small>先有显示记录，才有上屏证据</small></div>
      <div class="table-scroll rollback-table">
        <table aria-label="滚动动效逐拍复盘">
          <thead><tr><th scope="col">拍</th><th scope="col">完工帧</th><th scope="col">显示记录</th><th scope="col">判定</th><th scope="col">补登</th></tr></thead>
          <tbody>
            <tr v-for="beat in beats" :key="beat.tick" :data-testid="'beat-' + beat.tick">
              <th scope="row">第 {{ beat.tick }} 拍</th>
              <td>{{ beat.completions }} 帧{{ beat.completions > 1 ? '（同拍只算一次刷新）' : '' }}</td>
              <td>
                <span v-if="beat.display">{{ beat.display.presented ? '已上屏' : '未上屏' }}<small class="muted"> · {{ rowTime(beat.display.arrivedAt) }}{{ beat.display.late ? ' · 晚到' : '' }}</small></span>
                <span v-else class="muted">显示记录还没到</span>
              </td>
              <td><StatusPill :tone="statusTone[beatStatus(beat)]">{{ statusLabel[beatStatus(beat)] }}</StatusPill></td>
              <td>
                <div v-if="!beat.display" class="actions">
                  <AppButton class="small-button" :data-testid="'present-' + beat.tick" :disabled="visitor" @click="mark(beat.tick, true)">登记上屏</AppButton>
                  <AppButton class="small-button" :data-testid="'missed-' + beat.tick" :disabled="visitor" @click="mark(beat.tick, false)">登记未上屏</AppButton>
                </div>
                <small v-else class="muted">显示记录已登记</small>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="muted">第三拍两帧完工但显示记录未到时，该拍保持“待证”，既不算刷新也不当成已证实掉帧；晚到的显示记录才补上该拍的上屏证据。</p>
    </section>

    <div class="rollback-actions">
      <section class="panel">
        <h2>撤回单</h2>
        <p v-if="app.state.order" class="signed-note"><StatusPill tone="warn">已下撤回单</StatusPill><br />{{ app.state.order.reason }}<br /><small>{{ app.state.order.id }} · {{ rowTime(app.state.order.at) }}</small><br /><small>{{ basisSummary(app.state.order.basis) }}</small></p>
        <p v-else class="muted">还没有撤回单。连续三拍已证实没有新画面时才需要下撤回单，待证拍不能当成已证实掉帧。</p>
        <div class="actions action-row">
          <AppButton primary data-testid="issue-order" :disabled="!!app.state.order || visitor" @click="issueOrder">下撤回单</AppButton>
          <AppButton data-testid="retry-sample" :disabled="visitor" @click="retrySample">重试补样</AppButton>
        </div>
        <p v-if="app.state.samples.length" class="muted">最近补样：{{ app.state.samples[0].message }}（{{ rowTime(app.state.samples[0].at) }}）</p>
      </section>

      <section class="panel">
        <h2>发版动作</h2>
        <p v-if="app.state.release" class="signed-note">{{ releaseSummary(app.state.release) }}<small><br />{{ rowTime(app.state.release.at) }} · {{ basisSummary(app.state.release.basis) }}</small></p>
        <label class="field"><span>说明（可留空）</span><input v-model="releaseNote" placeholder="例如：赶发版先关动效，晚到记录到达后再复核" /></label>
        <div class="actions action-row">
          <AppButton data-testid="release-animation-off" :disabled="visitor" @click="decide('animation-off')">临时关动效放行</AppButton>
          <AppButton data-testid="release-hold" :disabled="visitor" @click="decide('hold')">暂缓整版</AppButton>
        </div>
        <p class="muted">临时关停属于放行缓解，不会改写成“已证实掉帧”；发版依据按当时显示记录冻结。</p>
      </section>

      <section class="panel">
        <h2>保存交接</h2>
        <label class="field"><span>交接说明</span><textarea v-model="handoffNote" rows="2" placeholder="写下当时的依据与取舍" /></label>
        <div class="actions action-row">
          <AppButton primary data-testid="save-handoff" :disabled="visitor" @click="saveHandoff">保存交接依据</AppButton>
          <AppButton :disabled="!selected || visitor" @click="selected && exportRollbackHandoff(selected)">导出交接 JSON</AppButton>
        </div>
        <div v-if="app.state.handoffs.length" class="run-list">
          <button v-for="row in app.state.handoffs" :key="row.id" class="run-choice" :aria-pressed="selected?.id === row.id" @click="selectedHandoff = row.id">
            <strong>{{ rowTime(row.at) }}</strong><small>{{ row.note }}</small>
          </button>
        </div>
        <p v-else class="muted">还没有交接记录。</p>
      </section>
    </div>
    <p v-if="feedback" class="feedback" role="status">{{ feedback }}</p>
  </main>
</template>
