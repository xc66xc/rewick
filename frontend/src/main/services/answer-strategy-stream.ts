import { answerStrategies, type AnswerStrategy } from '../../shared/types'

const prefix = '[[rewick:'
const maxHeaderLength = 64

/** Reads only the initial protocol line. Once body text starts, all further deltas pass through. */
export class AnswerStrategyStream {
  private pending: string | undefined = ''
  strategy?: AnswerStrategy

  read(delta: string): string {
    if (this.pending === undefined) return delta
    const text = this.pending + delta
    const head = text.trimStart()
    this.pending = undefined
    const token = /^\[\[rewick:([\w-]*)(\]{0,2})([ \t\r]*)(\n?)/.exec(head)
    if (!token) {
      if (prefix.startsWith(head)) {
        this.pending = text.slice(-maxHeaderLength)
        return text.slice(0, -maxHeaderLength)
      }
      return text
    }

    const [header, name, closing, padding, newline] = token
    const body = head.slice(header.length)
    if (!newline && !body) {
      // Only a prefix of a known name can still become a valid strategy on the next delta.
      const pendingName = answerStrategies.some(strategy => strategy.startsWith(name)) ? name : '-'
      this.pending = prefix + pendingName + closing + (padding ? ' ' : '')
      return ''
    }
    if (closing === ']]' && newline) this.strategy = answerStrategies.find(strategy => strategy === name)
    return body
  }

  finish(): string {
    const remaining = this.pending ?? ''
    this.pending = undefined
    return remaining.trimStart().startsWith('[[r') ? '' : remaining
  }
}
