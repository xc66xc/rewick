import type { TranscriptSegment } from '../../../shared/types'
import { isPureAcknowledgement } from './autoAnswerAcknowledgement'
import { isScenarioPreamble } from './scenarioPreamble'

const preambleLifetimeMs = 60_000

export type AutoAnswerState = 'off' | 'listening' | 'finalizing' | 'waiting' | 'queued' | 'editing' | 'manual'
export interface AutoAnswerSnapshot {
  active: boolean
  busy: boolean
  editing: boolean
  pauseMs: number
  segments: TranscriptSegment[]
}
export interface AutoAnswerOptions {
  read: () => AutoAnswerSnapshot
  answer: (selection: TranscriptQuestionSelection) => void
  includeTiming?: boolean
  onFiltered?: (feedbackCount: number, segmentIds: string[]) => void
  onState: (state: AutoAnswerState) => void
}
export interface TranscriptQuestionSelection {
  question: string
  transcript: string
  autoWaitMs?: number
  segmentIds?: string[]
}

function fingerprint(segment: TranscriptSegment): string {
  return `${segment.isFinal ? 'final' : 'partial'}:${segment.text.trim().replace(/\s+/g, ' ')}`
}

/** Receives an ASR event only after that segment has been merged into read().segments. */
export class AutoAnswerCoordinator {
  private active = false
  private wasEditing = false
  private disposed = false
  private state?: AutoAnswerState
  private timer?: ReturnType<typeof setTimeout>
  private readonly ignoredIds = new Set<string>()
  private readonly pending = new Map<string, string>()
  private preamble?: { expiresAt: number; segmentIds: string[]; feedbackCount: number }
  private changedAt = 0
  private finalChangedAt = 0

  constructor(private readonly options: AutoAnswerOptions) { this.refresh() }

  receive(segment: TranscriptSegment): void {
    if (this.disposed) return
    const snapshot = this.options.read()
    if (!this.syncActive(snapshot)) return
    this.expirePreamble()
    if (this.ignoredIds.has(segment.id)) return
    if (!snapshot.segments.some(value => value.id === segment.id)) return
    const next = fingerprint(segment)
    if (this.pending.get(segment.id) !== next) {
      // Speech that starts before the deadline can finish after it, including a same-ID revision.
      if (this.preamble && !isPureAcknowledgement(segment.text)) this.preamble = undefined
      this.pending.set(segment.id, next)
      this.changedAt = Date.now()
      if (segment.isFinal && !isPureAcknowledgement(segment.text)) this.finalChangedAt = performance.now()
    }
    this.evaluate(snapshot)
  }

  refresh(): void {
    if (this.disposed) return
    const snapshot = this.options.read()
    if (this.syncActive(snapshot)) this.evaluate(snapshot)
  }

  /** Manual answer/cancel wins over all audio already observed, including later revisions. */
  acknowledge(): void {
    if (this.disposed) return
    const snapshot = this.options.read()
    if (!this.syncActive(snapshot)) return
    for (const segment of snapshot.segments) this.ignoredIds.add(segment.id)
    this.consume()
    this.updateState('listening')
    this.evaluate(snapshot)
  }

  /** Editing a candidate hands the whole pending question to the user, without discarding future speech. */
  dismissPending(segmentId: string): void {
    if (this.disposed) return
    const snapshot = this.options.read()
    if (!this.syncActive(snapshot) || !this.pending.has(segmentId)) return
    this.consume()
    this.updateState('manual')
  }

  dispose(): void {
    this.disposed = true
    this.preamble = undefined
    this.clearTimer()
    this.pending.clear()
    this.ignoredIds.clear()
  }

  private syncActive(snapshot: AutoAnswerSnapshot): boolean {
    if (!snapshot.active) {
      this.active = false
      this.preamble = undefined
      this.wasEditing = false
      this.clearTimer()
      this.pending.clear()
      this.ignoredIds.clear()
      this.updateState('off')
      return false
    }
    if (!this.active) {
      this.active = true
      this.pending.clear()
      this.ignoredIds.clear()
      for (const segment of snapshot.segments) this.ignoredIds.add(segment.id)
      this.wasEditing = snapshot.editing
    }
    return true
  }

  private evaluate(snapshot: AutoAnswerSnapshot): void {
    this.clearTimer()
    this.expirePreamble()
    if (snapshot.editing) {
      this.wasEditing = true
      if (this.state !== 'manual' || this.pending.size > 0) this.updateState('editing')
      return
    }
    if (this.wasEditing) {
      this.wasEditing = false
      this.changedAt = Date.now()
    }
    const candidates = snapshot.segments.filter(segment => this.pending.has(segment.id))
    if (!candidates.length) {
      this.consume()
      if (this.state !== 'manual') this.updateState('listening')
      return
    }
    if (candidates.some(segment => !segment.isFinal)) { this.updateState('finalizing'); return }
    const pauseMs = Number.isFinite(snapshot.pauseMs) && snapshot.pauseMs > 0 ? snapshot.pauseMs : 1500
    const remaining = pauseMs - (Date.now() - this.changedAt)
    if (remaining > 0) {
      this.updateState('waiting')
      this.timer = setTimeout(() => this.refresh(), remaining)
      return
    }
    // Wait for final text and silence before filtering: a partial “嗯” may grow into a real question.
    // Filter before the busy check so feedback cannot become a queued answer after the current one ends.
    const spoken = candidates.filter(segment => !isPureAcknowledgement(segment.text))
    const question = spoken.map(segment => segment.text).join('\n').trim()
    if (!question) { this.options.onFiltered?.(candidates.length, candidates.map(segment => segment.id)); this.consume(); this.updateState('listening'); return }
    if (isScenarioPreamble(question)) {
      this.preamble = {
        expiresAt: this.preamble?.expiresAt ?? this.changedAt + preambleLifetimeMs,
        segmentIds: candidates.map(segment => segment.id),
        feedbackCount: candidates.length - spoken.length,
      }
      this.updateState('listening')
      this.timer = setTimeout(() => this.refresh(), Math.max(0, this.preamble.expiresAt - Date.now()))
      return
    }
    if (snapshot.busy) { this.updateState('queued'); return }
    const filteredCount = candidates.length - spoken.length
    if (filteredCount) this.options.onFiltered?.(filteredCount, candidates.filter(segment => isPureAcknowledgement(segment.text)).map(segment => segment.id))
    const lastId = candidates[candidates.length - 1].id
    const lastIndex = snapshot.segments.findIndex(segment => segment.id === lastId)
    const transcript = snapshot.segments.slice(0, lastIndex + 1).map(segment => segment.text).join('\n').slice(-18_000)
    // Consume before calling out: answer() may synchronously change busy and refresh this coordinator.
    this.consume()
    this.updateState('listening')
    this.options.answer({ question: question.slice(-12_000), transcript, segmentIds: candidates.map(segment => segment.id), ...(this.options.includeTiming ? { autoWaitMs: Math.max(0, performance.now() - this.finalChangedAt) } : {}) })
  }

  private expirePreamble(): void {
    const preamble = this.preamble
    if (!preamble || Date.now() < preamble.expiresAt) return
    this.preamble = undefined
    for (const id of preamble.segmentIds) {
      this.pending.delete(id)
      this.ignoredIds.add(id)
    }
    this.options.onFiltered?.(preamble.feedbackCount, preamble.segmentIds)
  }

  private consume(): void {
    this.clearTimer()
    this.preamble = undefined
    for (const id of this.pending.keys()) this.ignoredIds.add(id)
    this.pending.clear()
  }

  private clearTimer(): void {
    clearTimeout(this.timer)
    this.timer = undefined
  }

  private updateState(state: AutoAnswerState): void {
    if (state === this.state) return
    this.state = state
    this.options.onState(state)
  }
}
