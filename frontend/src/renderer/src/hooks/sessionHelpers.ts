import { previousTurnLimits, type Answer, type AnswerRequest, type SessionRecord, type TranscriptSegment } from '../../../shared/types'

export function newRecord(): SessionRecord {
  return { id: crypto.randomUUID(), createdAt: new Date().toISOString(), title: '未命名会话', segments: [], answers: [] }
}

export function mergeSegment(segments: TranscriptSegment[], incoming: TranscriptSegment): TranscriptSegment[] {
  const index = segments.findIndex(segment => segment.id === incoming.id)
  if (index < 0) return [...segments, incoming]
  if (segments[index].isFinal && !incoming.isFinal) return segments
  return segments.map(segment => segment.id === incoming.id
    ? segment.isEdited ? { ...incoming, text: segment.text, isEdited: true } : incoming
    : segment)
}

export function recentQuestion(segments: TranscriptSegment[], pendingIds: string[]): string {
  const recent = segments.slice(-4)
  const pending = new Set(pendingIds)
  let start = recent.length
  while (start > 0 && pending.has(recent[start - 1].id)) start--
  // A consumed sentence separates new speech from any older fragments still visible in the preview.
  const unread = recent.slice(start)
  const currentRound = unread.some(segment => segment.text.trim()) ? unread : recent
  return currentRound.map(segment => segment.text).join('\n').trim().slice(-2400)
}

function turnExcerpt(text: string, limit: number): string {
  if (text.length <= limit) return text
  const omission = '\n[中间已省略]\n'
  const available = limit - omission.length
  const head = text.slice(0, Math.ceil(available / 2)).replace(/[\uD800-\uDBFF]$/, '')
  const tail = text.slice(-Math.floor(available / 2)).replace(/^[\uDC00-\uDFFF]/, '')
  return head + omission + tail
}

export function completedTurn(answer: Answer | undefined): AnswerRequest['previousTurn'] {
  if (answer?.status !== 'complete' || answer.mode === 'algorithm' || !answer.text.trim()) return undefined
  return { question: turnExcerpt(answer.question, previousTurnLimits.question), answer: turnExcerpt(answer.text, previousTurnLimits.answer) }
}

// Clicking an old transcript or assembling out-of-order fragments must not introduce a later answer.
export function isNewTranscriptTail(segments: TranscriptSegment[], ids: string[], previousSegmentCount: number): boolean {
  const start = segments.length - ids.length
  return ids.length > 0 && start >= previousSegmentCount && ids.every((id, offset) => segments[start + offset].id === id)
}

export function formatTime(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

export function recordHasContent(record: SessionRecord): boolean {
  return Boolean(record.interviewSessionId) || record.segments.length > 0 || record.answers.length > 0
}
