// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { act, type ReactNode } from 'react'
import type { AnswerRequest, AppEvent, DesktopBridge, EnvironmentInput, InterviewLibrary, ModelInputSnapshot, SessionRecord, Settings, SettingsInput, TranscriptSegment } from '../src/shared/types'
import { resolveInterviewSettings } from '../src/shared/interview-settings'
import { defaultSettings } from '../src/shared/defaults'
import { useSession } from '../src/renderer/src/hooks/useSession'

vi.mock('../src/renderer/src/audio/capture', () => ({
  AudioCapture: class {
    start = vi.fn(async () => undefined)
    stop = vi.fn(async () => undefined)
  },
}))

afterEach(() => { cleanup(); vi.useRealTimers() })

function setup(fakeTimers = false) {
  if (fakeTimers) vi.useFakeTimers()
  const settings: Settings = {
    ...structuredClone(defaultSettings),
    asr: { ...defaultSettings.asr, hasApiKey: true },
    llm: { ...defaultSettings.llm, hasApiKey: true },
  }
  const listeners = new Set<(event: AppEvent) => void>()
  let records: SessionRecord[] = []
  let sessionId = 'asr-one'
  const createdAt = new Date().toISOString()
  const library: InterviewLibrary = { resumes: [], targets: [], activeEnvironmentId: 'environment-one', environments: [
    { id: 'environment-one', name: '原环境', interviewType: 'technical' as const, resumeId: null, targetId: null, referenceIds: [], createdAt, updatedAt: createdAt },
    { id: 'environment-two', name: '新环境', interviewType: 'technical' as const, resumeId: null, targetId: null, referenceIds: [], createdAt, updatedAt: createdAt },
  ] }
  const bridge = { invitationSettings: vi.fn(async () => ({ enabled: false, rewardSeconds: 0, version: 0 })), invitationMine: vi.fn(), invitationCreateCode: vi.fn(),
    getPackageCatalog: vi.fn(async () => ({ paymentAvailable: false, paymentMethods: [], packages: [] })),
    getPaymentOrders: vi.fn(async () => []),
    createPaymentOrder: vi.fn(async () => { throw new Error('unused') }),
    refreshPaymentOrder: vi.fn(async () => { throw new Error('unused') }),
    getHistoryPage: vi.fn(async () => ({ records: [], nextCursor: null })),
    getHistoryDetail: vi.fn(async () => { throw new Error('unused') }),
    getHistorySyncStatus: vi.fn(async () => '已同步'),
    getRememberedLogin: vi.fn(async () => null),
    openPaymentCheckout: vi.fn(),
    cancelPaymentOrder: vi.fn(async () => { throw new Error('unused') }),
    getWallet: vi.fn(async () => ({ availableSeconds: 3600, version: 0, serverTime: new Date().toISOString(), session: null })),
    startInterview: vi.fn(async () => ({ availableSeconds: 3600, version: 0, serverTime: new Date().toISOString(), session: null })),
    endInterview: vi.fn(async () => null),
    requestPasswordResetCode: vi.fn(async () => ({ retryAfterSeconds: 60, expiresInSeconds: 600 })), resetPassword: vi.fn(async () => undefined),
    platformRegister: vi.fn(async () => settings), requestEmailCode: vi.fn(async () => ({ retryAfterSeconds: 60, expiresInSeconds: 600 })),
    saveCustomService: vi.fn(async () => settings), testCustomService: vi.fn(async () => ({ latencyMs: 1, message: 'ok' })), removeCustomService: vi.fn(async () => settings),
    platformLogin: vi.fn(async () => settings),
    platformLogout: vi.fn(async () => settings),
    refreshPlatform: vi.fn(async () => settings),
    getCaptureError: vi.fn(async () => null),
    getSettings: vi.fn(async () => settings),
    recognizeScreenshot: vi.fn(async (_requestId: string) => ({ question: '给定整数数组，返回两数之和的下标。', language: 'Python' as const })),
    getSourceShortcut: vi.fn(async () => ({ accelerator: '' })),
    saveSourceShortcut: vi.fn(async (value: { accelerator: string }) => value),
    saveSettings: vi.fn(async (input: SettingsInput) => {
      settings.interviewTarget = input.interviewTarget
      settings.autoAnswer = input.autoAnswer
      return { ...settings, interviewTarget: input.interviewTarget }
    }),
    testModel: vi.fn(async () => ({ latencyMs: 1, message: 'OK' })),
    importContext: vi.fn(async () => null),
    importTarget: vi.fn(async () => null),
    getInterviewLibrary: vi.fn(async () => structuredClone(library)),
    saveResume: vi.fn(async () => structuredClone(library)),
    removeResume: vi.fn(async () => structuredClone(library)),
    saveTarget: vi.fn(async () => structuredClone(library)),
    removeTarget: vi.fn(async () => structuredClone(library)),
    extractEnvironmentHotwords: vi.fn(async () => []),
    saveEnvironmentStamp: vi.fn(),
    saveEnvironment: vi.fn(async (input: EnvironmentInput) => {
      library.environments = library.environments.map(value => value.id === input.id ? { ...value, ...input } : value)
      return structuredClone(library)
    }),
    removeEnvironment: vi.fn(async () => structuredClone(library)),
    activateEnvironment: vi.fn(async (id: string) => {
      library.activeEnvironmentId = id
      Object.assign(settings, resolveInterviewSettings(settings, library))
      return structuredClone(settings)
    }),
    listReferences: vi.fn(async () => []),
    importReferences: vi.fn(async () => []),
    previewReference: vi.fn(async () => { throw new Error('没有测试资料') }),
    updateReference: vi.fn(async () => undefined),
    removeReference: vi.fn(async () => undefined),
    reindexReference: vi.fn(async () => undefined),
    startAsr: vi.fn(async () => ({ sessionId })),
    sendAudio: vi.fn(),
    stopAsr: vi.fn(async () => undefined),
    generateAnswer: vi.fn(async (_request: AnswerRequest): Promise<void> => undefined),
    cancelAnswer: vi.fn(async () => undefined),
    setAlwaysOnTop: vi.fn(async (value: boolean) => value),
    setCompact: vi.fn(async () => undefined),
    getHistory: vi.fn(async () => structuredClone(records)),
    stageSessionForLogout: vi.fn(async () => undefined),
    saveSession: vi.fn(async (record: SessionRecord) => {
      records = [structuredClone(record), ...records.filter(item => item.id !== record.id)]
    }),
    removeSession: vi.fn(async (id: string) => { records = records.filter(record => record.id !== id) }),
    exportSession: vi.fn(async (_record: SessionRecord) => true),
    getWindowPreferences: vi.fn(async () => ({ backgroundOpacity: 35, contentProtection: true })),
    saveWindowPreferences: vi.fn(async value => value),
    onEvent: (listener: (event: AppEvent) => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    mock: {} as DesktopBridge['mock'],
  } satisfies DesktopBridge
  let action: () => void | Promise<void> = () => undefined
  let actionResult: Promise<void> = Promise.resolve()
  // Drive the hook's public controller from a user event; the real editor is covered by Electron E2E.
  function ControllerDriver({ children }: { children: ReactNode }) {
    return <><button type="button" onClick={() => { actionResult = Promise.resolve(action()) }}>执行会话操作</button>{children}</>
  }
  const user = userEvent.setup()
  const { result, unmount } = renderHook(() => useSession(bridge, settings, bridge.saveSettings, value => { Object.assign(settings, value) }), { wrapper: ControllerDriver })
  async function run(next: () => void | Promise<void>) {
    // Timer-boundary hook tests drive public operations in act without user-event's async timer drain.
    if (fakeTimers) { await act(async () => { await next() }); return }
    action = next
    await user.click(screen.getByRole('button', { name: '执行会话操作' }))
    await actionResult
  }
  async function receive(segment: TranscriptSegment) {
    await run(() => listeners.forEach(listener => listener({ kind: 'transcript', sessionId, segment })))
  }
  async function emit(event: AppEvent) { await run(() => listeners.forEach(listener => listener(event))) }
  return { result, bridge, run, receive, emit, unmount, setAsrSessionId: (value: string) => { sessionId = value } }
}

function segment(text: string, overrides: Partial<TranscriptSegment> = {}): TranscriptSegment {
  return { id: 'sentence-one', text, startMs: 0, isFinal: false, ...overrides }
}

describe('submitting the current question', () => {
  it('keeps a standalone typed announcement in the composer until the question is supplied', async () => {
    const { result, bridge, run } = setup(true)
    await run(() => result.current.setQuestion('下面问你一个开放性问题。'))
    await run(() => result.current.generate())
    expect(result.current.question).toBe('下面问你一个开放性问题。')
    expect(result.current.record.answers).toEqual([])
    expect(bridge.generateAnswer).not.toHaveBeenCalled()
    await run(() => result.current.setQuestion(result.current.question + '怎么权衡成本和延迟？'))
    await run(() => result.current.generate())
    expect(bridge.generateAnswer).toHaveBeenCalledTimes(1)
    expect(bridge.generateAnswer.mock.calls[0][0].question).toBe('下面问你一个开放性问题。怎么权衡成本和延迟？')
  })

  it('keeps a pending spoken opener out of blank-composer submissions and expires only its preview', async () => {
    const { result, bridge, run, emit, receive } = setup(true)
    await run(() => result.current.start())
    await receive(segment('上一轮的完整问题？', { id: 'prior', isFinal: true }))
    await run(() => { vi.advanceTimersByTime(1500) })
    await emit({ kind: 'answer-done', requestId: bridge.generateAnswer.mock.calls[0][0].requestId, cancelled: false })
    await receive(segment('我出个场景题。', { id: 'preamble', isFinal: true }))
    await run(() => { vi.advanceTimersByTime(1500) })
    await run(() => result.current.generate())
    expect(bridge.generateAnswer).toHaveBeenCalledTimes(1)
    expect(result.current.questionPreview?.text).toBe('我出个场景题。')
    await run(() => { vi.advanceTimersByTime(60_000) })
    expect(result.current.questionPreview).toBeUndefined()
    expect(result.current.record.segments.at(-1)?.text).toBe('我出个场景题。')
    expect(bridge.generateAnswer).toHaveBeenCalledTimes(1)
  })

  it('uses only new pending speech as the next question after an answered scenario', async () => {
    const { result, bridge, run, emit, receive } = setup(true)
    await run(() => result.current.start())
    await receive(segment('我出个场景题，支付重试怎么防重？', { isFinal: true }))
    await run(() => result.current.generate())
    const id = bridge.generateAnswer.mock.calls[0][0].requestId
    await emit({ kind: 'answer-delta', requestId: id, delta: '我会优先确认扣款状态。' })
    await emit({ kind: 'answer-done', requestId: id, cancelled: false })
    await receive(segment('什么是 SSE？', { id: 'new-topic', isFinal: true }))
    await run(() => result.current.generate())
    const next = bridge.generateAnswer.mock.calls[1][0]
    expect(next.question).toBe('什么是 SSE？')
    expect(next.transcript).toContain('我出个场景题')
    expect(next.previousTurn?.question).toBe('我出个场景题，支付重试怎么防重？')
  })

  it('passes bounded head and tail of only the immediately completed turn for a typed follow-up', async () => {
    const { result, bridge, run, emit } = setup(true)
    const question = '我有一个场景题。' + '甲'.repeat(1200) + '约束是同一用户可多次下单。'
    const answer = '可以用业务请求标识。' + '乙'.repeat(800) + '每次独立购买使用新标识。'
    await run(() => result.current.setQuestion(question))
    await run(() => result.current.generate())
    const first = bridge.generateAnswer.mock.calls[0][0]
    expect(first.previousTurn).toBeUndefined()
    await emit({ kind: 'answer-delta', requestId: first.requestId, delta: answer })
    await emit({ kind: 'answer-done', requestId: first.requestId, cancelled: false })
    await run(() => result.current.setQuestion('如果限购一次呢？'))
    await run(() => result.current.generate())
    const second = bridge.generateAnswer.mock.calls[1][0]
    expect(second.question).toBe('如果限购一次呢？')
    expect(second.previousTurn?.question).toMatch(/^我有一个场景题。甲+\s+\[中间已省略\]\s+甲+约束是同一用户可多次下单。$/)
    expect(second.previousTurn?.answer).toMatch(/^可以用业务请求标识。乙+\s+\[中间已省略\]\s+乙+每次独立购买使用新标识。$/)
    expect(second.previousTurn?.question).toHaveLength(1000)
    expect(second.previousTurn?.answer).toHaveLength(600)
    expect(second.transcript).toBe('')
    await emit({ kind: 'answer-done', requestId: second.requestId, cancelled: true })
    await run(() => result.current.setQuestion('接着问。'))
    await run(() => result.current.generate())
    expect(bridge.generateAnswer.mock.calls[2][0].previousTurn).toBeUndefined()
  })

  it.each(['单条旧转写', '手动组合旧转写', '新面试'] as const)('isolates a past answer across %s', async boundary => {
    const { result, bridge, run, emit, receive } = setup(true)
    await run(() => result.current.prepareRecording('interview-one'))
    await run(() => result.current.start())
    await receive(segment('早先的问题？', { isFinal: true }))
    await run(() => result.current.setQuestion('我出个场景题，如果支付超时怎么处理？'))
    await run(() => result.current.generate())
    const id = bridge.generateAnswer.mock.calls[0][0].requestId
    await emit({ kind: 'answer-delta', requestId: id, delta: '我会先查交易状态。' })
    await emit({ kind: 'answer-done', requestId: id, cancelled: false })
    if (boundary === '单条旧转写') await run(() => result.current.answerSegment('sentence-one'))
    if (boundary === '手动组合旧转写') {
      await run(() => { result.current.appendSegmentToQuestion('sentence-one') })
      await run(() => result.current.generate())
    }
    if (boundary === '新面试') {
      await run(() => result.current.prepareRecording('interview-two'))
      await run(() => result.current.setQuestion('换一个情况呢？'))
      await run(() => result.current.generate())
    }
    expect(bridge.generateAnswer.mock.calls[1][0].previousTurn).toBeUndefined()
  })

  it('freezes only final rewrite context at submission and does not resubmit on live subtitle changes', async () => {
    const { result, bridge, run, receive } = setup()
    const settings = await bridge.getSettings()
    settings.autoAnswer.enabled = false
    settings.platform = { ...settings.platform, enabled: true, baseUrl: 'http://127.0.0.1:8080', authenticated: true, capabilities: { llm: true, asr: true }, models: { llm: 'model', asr: 'asr' }, questionRewrite: { enabled: true, timeoutMs: 1500 } }
    await run(() => result.current.start())
    await receive(segment('员工助手有多个服务实例。', { id: 'before', isFinal: true }))
    await receive(segment('临时字幕', { id: 'partial' }))
    await receive(segment('锁到期怎么办？', { id: 'current', isFinal: true }))
    await run(() => result.current.answerSegment('current'))
    const submitted = bridge.generateAnswer.mock.calls[0][0]
    expect(submitted).toMatchObject({ question: '锁到期怎么办？', rewriteContext: ['员工助手有多个服务实例。'] })
    await receive(segment('之后又收到一句话。', { id: 'after', isFinal: true }))
    expect(submitted.rewriteContext).toEqual(['员工助手有多个服务实例。'])
    expect(bridge.generateAnswer).toHaveBeenCalledTimes(1)
  })

  it('saves rewrite metadata on the same raw question and ignores stale progress after completion', async () => {
    const { result, bridge, run, emit } = setup()
    await run(() => result.current.setQuestion('那个锁过期了还没做完咋办？'))
    await run(() => result.current.generate())
    const id = bridge.generateAnswer.mock.calls[0][0].requestId
    const rewrite = { status: 'rewritten' as const, question: 'Redis 锁到期但任务未完成时如何处理？', reason: null, model: 'rewrite-model', durationMs: 100, platformVersion: 3 }
    await emit({ kind: 'answer-preparing', requestId: 'stale', stage: 'question-rewrite' })
    expect(result.current.record.answers[0].preparationStage).toBeUndefined()
    await emit({ kind: 'answer-preparing', requestId: id, stage: 'question-rewrite' })
    expect(result.current.record.answers[0].preparationStage).toBe('question-rewrite')
    await emit({ kind: 'answer-preparing', requestId: id, stage: 'retrieval', questionRewrite: rewrite })
    await emit({ kind: 'answer-request', requestId: id, modelInput: { model: 'answer-model', messages: [{ role: 'user', content: 'actual sent question' }] } })
    expect(result.current.record.answers[0].preparationStage).toBeUndefined()
    await emit({ kind: 'answer-done', requestId: id, cancelled: false })
    expect(result.current.record.answers).toHaveLength(1)
    expect(result.current.record.answers[0]).toMatchObject({ question: '那个锁过期了还没做完咋办？', questionRewrite: rewrite, status: 'complete' })
    await waitFor(() => expect(bridge.saveSession).toHaveBeenCalled())
    expect(bridge.saveSession.mock.calls.at(-1)?.[0].answers[0].questionRewrite).toEqual(rewrite)
    await emit({ kind: 'answer-preparing', requestId: id, stage: 'question-rewrite' })
    expect(result.current.record.answers[0].preparationStage).toBeUndefined()
  })

  it('still submits pure feedback when explicitly entered by the user', async () => {
    const { result, bridge, run } = setup()
    await run(() => result.current.setQuestion('嗯'))
    await run(() => result.current.generate())
    expect(bridge.generateAnswer.mock.calls[0][0].question).toBe('嗯')
  })

  it('still answers a feedback transcript sentence when explicitly requested', async () => {
    const { result, bridge, run, receive } = setup()
    await run(() => result.current.start())
    await receive(segment('好的', { isFinal: true }))
    await run(() => result.current.answerSegment('sentence-one'))
    expect(bridge.generateAnswer.mock.calls[0][0].question).toBe('好的')
  })
  it.each(['complete', 'error'] as const)('clears the submitted draft before IPC settles and preserves the next draft on %s', async outcome => {
    const { result, bridge, run, emit } = setup()
    let resolveRequest: () => void = () => undefined
    let rejectRequest: (error: Error) => void = () => undefined
    bridge.generateAnswer.mockImplementationOnce(() => new Promise<void>((resolve, reject) => { resolveRequest = resolve; rejectRequest = reject }))
    await run(() => result.current.setQuestion('  如何处理缓存失效？  '))
    let pending: Promise<void> = Promise.resolve()
    await run(() => { pending = result.current.generate() })
    expect(result.current.question).toBe('')
    expect(bridge.generateAnswer.mock.calls[0][0].question).toBe('如何处理缓存失效？')
    expect(result.current.record.answers[0]).toMatchObject({ question: '如何处理缓存失效？', status: 'streaming' })
    await run(() => result.current.setQuestion('下一题：如何监控命中率？'))
    await run(async () => {
      if (outcome === 'complete') resolveRequest()
      else rejectRequest(new Error('模拟连接失败'))
      await pending
    })
    if (outcome === 'complete') await emit({ kind: 'answer-done', requestId: bridge.generateAnswer.mock.calls[0][0].requestId, cancelled: false })
    expect(result.current.question).toBe('下一题：如何监控命中率？')
    expect(result.current.record.answers[0]).toMatchObject({ question: '如何处理缓存失效？', status: outcome })
    await run(() => result.current.generate())
    expect(bridge.generateAnswer.mock.calls[1][0].question).toBe('下一题：如何监控命中率？')
    expect(result.current.question).toBe('')
  })

  it('preserves the draft when the model is not configured', async () => {
    const { result, bridge, run } = setup()
    const settings = await bridge.getSettings()
    settings.llm.hasApiKey = false
    await run(() => result.current.setQuestion('配置好模型后再问的问题'))
    await run(() => result.current.generate())
    expect(result.current.question).toBe('配置好模型后再问的问题')
    expect(bridge.generateAnswer).not.toHaveBeenCalled()
    expect(result.current.record.answers).toEqual([])
  })

  it.each([false, true])('preserves a separate composer draft for a selected question (automatic: %s)', async automatic => {
    const { result, bridge, run } = setup()
    await run(() => result.current.setQuestion('我正在准备的下一题'))
    await run(() => result.current.generate({ question: '面试官的当前问题？', transcript: '面试官的当前问题？' }, automatic))
    expect(result.current.question).toBe('我正在准备的下一题')
    expect(bridge.generateAnswer.mock.calls[0][0].question).toBe('面试官的当前问题？')
  })
})

describe('assembling transcript segments into one question', () => {
  it('appends in click order without losing existing text or rapid additions before React rerenders', async () => {
    const { result, bridge, run, receive } = setup()
    await run(() => result.current.start())
    await receive(segment('第一段问题', { isFinal: true }))
    await receive(segment('第二段补充', { id: 'sentence-two', isFinal: true }))
    await run(() => result.current.setQuestion('已有的手动说明'))
    await run(() => {
      expect(result.current.appendSegmentToQuestion('sentence-two')).toBe(true)
      expect(result.current.appendSegmentToQuestion('sentence-one')).toBe(true)
    })
    expect(result.current.question).toBe('已有的手动说明\n第二段补充\n第一段问题')
    expect(result.current.questionAssembling).toBe(true)
    expect(result.current.autoAnswer.enabled).toBe(true)
    expect(bridge.generateAnswer).not.toHaveBeenCalled()
    expect(bridge.saveSettings).not.toHaveBeenCalled()
  })

  it('uses the visible interim edit snapshot before blur and never rewrites an appended draft', async () => {
    const { result, run, receive } = setup()
    await run(() => result.current.start())
    await receive(segment('你如何处理换存'))
    await run(() => result.current.beginSegmentEdit('sentence-one'))
    await receive(segment('你如何处理缓存失效？', { isFinal: true, endMs: 1000 }))
    await run(() => {
      expect(result.current.appendSegmentToQuestion('sentence-one')).toBe(true)
      result.current.finishSegmentEdit('sentence-one')
    })
    expect(result.current.record.segments[0].text).toBe('你如何处理缓存失效？')
    expect(result.current.question).toBe('你如何处理换存')
    await run(() => result.current.editSegment('sentence-one', '你如何处理 Redis 缓存失效？'))
    expect(result.current.question).toBe('你如何处理换存')
  })

  it('rejects empty, stale, and oversized additions without starting assembly or truncating the draft', async () => {
    const { result, run, receive, bridge } = setup()
    await run(() => result.current.start())
    await receive(segment(' \n '))
    await run(() => {
      expect(result.current.appendSegmentToQuestion('sentence-one')).toBe(false)
      expect(result.current.appendSegmentToQuestion('missing-id')).toBe(false)
    })
    expect(result.current.questionAssembling).toBe(false)
    await receive(segment('补充', { isFinal: true }))
    await run(() => result.current.setQuestion('字'.repeat(12000)))
    await run(() => { expect(result.current.appendSegmentToQuestion('sentence-one')).toBe(false) })
    expect(result.current.question).toBe('字'.repeat(12000))
    expect(result.current.questionAssembling).toBe(false)
    expect(result.current.error).toContain('12,000')
    await run(() => result.current.setQuestion('字'.repeat(11997)))
    await run(() => { expect(result.current.appendSegmentToQuestion('sentence-one')).toBe(true) })
    expect(result.current.question).toHaveLength(12000)
    expect(result.current.questionAssembling).toBe(true)
    expect(result.current.error).toBe('')
    expect(bridge.generateAnswer).not.toHaveBeenCalled()
  })

  it('cancels a nearly due silence timer synchronously and remains paused through new speech and window blur', async () => {
    const { result, run, receive, bridge } = setup(true)
    await run(() => result.current.start())
    await receive(segment('请介绍项目架构？', { isFinal: true, endMs: 1000 }))
    await run(() => { vi.advanceTimersByTime(1499) })
    await run(() => {
      expect(result.current.appendSegmentToQuestion('sentence-one')).toBe(true)
      vi.advanceTimersByTime(2)
    })
    await receive(segment('其中有哪些难点？', { id: 'sentence-two', isFinal: true, endMs: 2000 }))
    await run(() => { window.dispatchEvent(new Event('blur')); vi.advanceTimersByTime(4000) })
    expect(result.current.status).toBe('listening')
    expect(result.current.questionAssembling).toBe(true)
    expect(bridge.generateAnswer).not.toHaveBeenCalled()
    expect(bridge.stopAsr).not.toHaveBeenCalled()
  })

  it.each(['submit', 'clear'] as const)('resumes on %s without sending old interim revisions, then answers a new segment', async action => {
    const { result, run, receive, emit, bridge } = setup(true)
    await run(() => result.current.start())
    await receive(segment('请介绍项目架构？', { isFinal: true, endMs: 1000 }))
    await run(() => { result.current.appendSegmentToQuestion('sentence-one') })
    await receive(segment('其中的难点', { id: 'sentence-two' }))
    await run(() => { result.current.appendSegmentToQuestion('sentence-two'); vi.advanceTimersByTime(3000) })
    expect(bridge.generateAnswer).not.toHaveBeenCalled()
    if (action === 'submit') {
      await run(() => result.current.generate())
      const request = bridge.generateAnswer.mock.calls[0][0]
      expect(request.question).toBe('请介绍项目架构？\n其中的难点')
      await emit({ kind: 'answer-done', requestId: request.requestId, cancelled: false })
    } else await run(() => result.current.setQuestion(' \n '))
    expect(result.current.question.trim()).toBe('')
    expect(result.current.questionAssembling).toBe(false)
    const submitted = action === 'submit' ? 1 : 0
    await receive(segment('其中的难点是什么？', { id: 'sentence-two', isFinal: true, endMs: 2000 }))
    await run(() => { vi.advanceTimersByTime(2000) })
    expect(bridge.generateAnswer).toHaveBeenCalledTimes(submitted)
    await receive(segment('新问题：如何设计监控？', { id: 'sentence-three', isFinal: true, endMs: 3000 }))
    await run(() => { vi.advanceTimersByTime(1500) })
    expect(bridge.generateAnswer).toHaveBeenCalledTimes(submitted + 1)
    expect(bridge.generateAnswer.mock.calls.at(-1)?.[0].question).toBe('新问题：如何设计监控？')
  })

  it('keeps assembly paused when an older answer completes, a sentence is answered, or generation is cancelled', async () => {
    const { result, run, receive, emit, bridge } = setup(true)
    await run(() => result.current.start())
    await run(() => result.current.setQuestion('上一题'))
    await run(() => result.current.generate())
    const oldRequest = bridge.generateAnswer.mock.calls[0][0]
    await receive(segment('这次项目如何设计？', { isFinal: true, endMs: 1000 }))
    await run(() => { result.current.appendSegmentToQuestion('sentence-one') })
    await receive(segment('如何保证稳定性？', { id: 'sentence-two', isFinal: true, endMs: 2000 }))
    await emit({ kind: 'answer-done', requestId: oldRequest.requestId, cancelled: false })
    await run(() => { vi.advanceTimersByTime(3000) })
    expect(bridge.generateAnswer).toHaveBeenCalledTimes(1)
    await run(() => result.current.answerSegment('sentence-two'))
    await run(() => result.current.cancel())
    await run(() => { vi.advanceTimersByTime(3000) })
    expect(bridge.generateAnswer).toHaveBeenCalledTimes(2)
    expect(result.current.question).toBe('这次项目如何设计？')
    expect(result.current.questionAssembling).toBe(true)
  })

  it('keeps the assembled draft paused when model validation fails and releases it after a valid submission', async () => {
    const { result, run, receive, bridge } = setup()
    await run(() => result.current.start())
    await receive(segment('请介绍你的项目？', { isFinal: true, endMs: 1000 }))
    await run(() => { result.current.appendSegmentToQuestion('sentence-one') })
    const settings = await bridge.getSettings()
    settings.llm.hasApiKey = false
    await run(() => result.current.generate())
    expect(result.current.questionAssembling).toBe(true)
    expect(result.current.question).toBe('请介绍你的项目？')
    expect(bridge.generateAnswer).not.toHaveBeenCalled()
    settings.llm.hasApiKey = true
    await run(() => result.current.generate())
    expect(result.current.questionAssembling).toBe(false)
    expect(result.current.question).toBe('')
  })

  it.each(['reset', 'environment', 'delete'] as const)('keeps assembly through transcription stop and clears it with %s', async action => {
    const { result, run, receive } = setup()
    await run(() => result.current.start())
    await receive(segment('旧会话的问题', { isFinal: true, endMs: 1000 }))
    await run(() => { result.current.appendSegmentToQuestion('sentence-one') })
    await run(() => result.current.stop())
    expect(result.current.questionAssembling).toBe(true)
    if (action === 'reset') await run(() => result.current.reset())
    else if (action === 'environment') await run(() => result.current.activateEnvironment('environment-two'))
    else await run(() => result.current.removeSession(result.current.record.id))
    expect(result.current.questionAssembling).toBe(false)
    expect(result.current.question).toBe('')
    expect(result.current.record.segments).toEqual([])
  })
})

describe('editing a live transcript through the session controller', () => {
  it('deletes the idle current session without resaving it and creates a fresh workspace', async () => {
    const { result, run, receive, bridge } = setup()
    await run(() => result.current.activateEnvironment('environment-one'))
    await run(() => result.current.start())
    await receive(segment('需要删除的转写', { isFinal: true, endMs: 1000 }))
    await run(() => result.current.stop())
    const id = result.current.record.id
    await run(() => result.current.setQuestion('旧草稿'))
    const saves = bridge.saveSession.mock.calls.length
    await run(() => result.current.removeSession(id))
    expect(bridge.removeSession).toHaveBeenCalledExactlyOnceWith(id)
    expect(result.current.record.id).not.toBe(id)
    expect(result.current.record.segments).toEqual([])
    expect(result.current.question).toBe('')
    expect(bridge.saveSession).toHaveBeenCalledTimes(saves)
    await waitFor(() => expect(result.current.history.some(record => record.id === id)).toBe(false))
    await run(() => result.current.setQuestion('新的问题'))
    await run(() => result.current.generate())
    expect(bridge.generateAnswer.mock.calls.at(-1)?.[0].environmentId).toBe('environment-one')
  })

  it('preserves a failed deletion and allows retry without clearing the active draft', async () => {
    const { result, run, receive, bridge } = setup()
    await run(() => result.current.start())
    await receive(segment('应保留的转写', { isFinal: true, endMs: 1000 }))
    await run(() => result.current.stop())
    await run(() => result.current.setQuestion('应保留的草稿'))
    const original = result.current.record
    bridge.removeSession.mockRejectedValueOnce(new Error('磁盘写入失败'))
    await run(async () => { await expect(result.current.removeSession(original.id)).rejects.toThrow('磁盘写入失败') })
    expect(result.current.record).toEqual(original)
    expect(result.current.question).toBe('应保留的草稿')
    await run(() => result.current.removeSession(original.id))
    expect(result.current.record.id).not.toBe(original.id)
  })

  it('blocks current deletion during recording or generation but permits unrelated history deletion', async () => {
    const { result, run, bridge } = setup()
    const id = result.current.record.id
    await run(() => result.current.start())
    await run(async () => { await expect(result.current.removeSession(id)).rejects.toThrow('停止转写和回答') })
    await run(() => result.current.removeSession('old-session'))
    expect(result.current.record.id).toBe(id)
    expect(result.current.status).toBe('listening')
    await run(() => result.current.stop())
    await run(() => result.current.setQuestion('生成中的问题'))
    await run(() => result.current.generate())
    await run(async () => { await expect(result.current.removeSession(id)).rejects.toThrow('停止转写和回答') })
    expect(bridge.removeSession).toHaveBeenCalledExactlyOnceWith('old-session')
    expect(bridge.cancelAnswer).not.toHaveBeenCalled()
  })

  it.each(['focus', 'change'] as const)('hands a pending question to manual control on %s without preventing sentence answers', async action => {
    const { result, run, receive, bridge } = setup()
    await run(() => result.current.start())
    await receive(segment('如何设计缓存？', { isFinal: true, endMs: 1000 }))
    expect(result.current.autoAnswerState).toBe('waiting')
    await run(() => action === 'focus'
      ? result.current.beginSegmentEdit('sentence-one')
      : result.current.editSegment('sentence-one', '如何设计 Redis 缓存？'))
    expect(result.current.autoAnswerState).toBe('manual')
    await run(() => { window.dispatchEvent(new Event('blur')) })
    expect(result.current.autoAnswerState).toBe('manual')
    await receive(segment('如何设计分布式缓存？', { isFinal: true, endMs: 1200 }))
    expect(result.current.autoAnswerState).toBe('manual')
    expect(bridge.generateAnswer).not.toHaveBeenCalled()
    const visible = result.current.record.segments[0].text
    await run(() => result.current.answerSegment('sentence-one'))
    expect(bridge.generateAnswer).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ question: visible }))
  })

  it('freezes a focused sentence and applies the newest recognition on blur when no edit was made', async () => {
    const { result, run, receive, bridge } = setup()
    await run(() => result.current.start())
    await receive(segment('如何设计换存'))
    await run(() => result.current.beginSegmentEdit('sentence-one'))
    await receive(segment('如何设计缓存'))
    await receive(segment('如何设计缓存一致性？', { isFinal: true, endMs: 2000 }))
    expect(result.current.record.segments[0].text).toBe('如何设计换存')
    expect(result.current.record.segments[0].isEdited).not.toBe(true)

    await run(() => result.current.finishSegmentEdit('sentence-one'))
    await waitFor(() => expect(result.current.record.segments[0]).toMatchObject({ text: '如何设计缓存一致性？', isFinal: true, endMs: 2000 }))
    expect(result.current.record.segments[0].isEdited).not.toBe(true)
    await waitFor(() => expect(bridge.saveSession).toHaveBeenCalled())
    expect(bridge.saveSession.mock.calls.at(-1)?.[0].segments[0].text).toBe('如何设计缓存一致性？')
  })

  it('immediately records manual text and keeps it when ASR finalizes or revises the sentence', async () => {
    const { result, run, receive } = setup()
    await run(() => result.current.start())
    await receive(segment('解释下 ready 的使用'))
    await run(() => result.current.beginSegmentEdit('sentence-one'))
    await run(() => result.current.editSegment('sentence-one', '解释一下 Redis 的使用'))
    expect(result.current.record.segments[0]).toMatchObject({ text: '解释一下 Redis 的使用', isEdited: true })
    await receive(segment('解释一下瑞迪斯的使用', { isFinal: true, endMs: 1500 }))
    await run(() => result.current.finishSegmentEdit('sentence-one'))
    expect(result.current.record.segments[0]).toMatchObject({ text: '解释一下 Redis 的使用', isEdited: true, isFinal: true, endMs: 1500 })

    await receive(segment('服务端再次修订', { isFinal: true, endMs: 1700 }))
    expect(result.current.record.segments[0]).toMatchObject({ text: '解释一下 Redis 的使用', isEdited: true, isFinal: true, endMs: 1700 })
  })

  it('allows deliberate empty text without restoring the ASR version or submitting an empty question', async () => {
    const { result, run, receive, bridge } = setup()
    await run(() => result.current.start())
    await receive(segment('不需要的背景噪声'))
    await run(() => result.current.beginSegmentEdit('sentence-one'))
    await run(() => result.current.editSegment('sentence-one', ''))
    await run(() => result.current.finishSegmentEdit('sentence-one'))
    await receive(segment('不需要的背景噪声。', { isFinal: true, endMs: 800 }))
    expect(result.current.record.segments[0]).toMatchObject({ text: '', isEdited: true, isFinal: true, endMs: 800 })
    await run(() => result.current.answerSegment('sentence-one'))
    expect(bridge.generateAnswer).not.toHaveBeenCalled()
    await waitFor(() => expect(bridge.saveSession.mock.calls.at(-1)?.[0].segments[0]).toMatchObject({ text: '', isEdited: true }))
  })

  it('keeps appending other sentences while one sentence is being edited', async () => {
    const { result, run, receive } = setup()
    await run(() => result.current.start())
    await receive(segment('第一个问题'))
    await run(() => result.current.beginSegmentEdit('sentence-one'))
    await receive(segment('第一个问题的ASR修订'))
    await receive(segment('第二个问题', { id: 'sentence-two', startMs: 2000, endMs: 3000, isFinal: true }))
    expect(result.current.record.segments.map(value => value.text)).toEqual(['第一个问题', '第二个问题'])
    await run(() => result.current.editSegment('sentence-one', '修改后的第一个问题'))
    await run(() => result.current.finishSegmentEdit('sentence-one'))
    expect(result.current.record.segments.map(value => value.text)).toEqual(['修改后的第一个问题', '第二个问题'])
  })

  it('uses edited text as the question and context for both sentence answers and normal generation', async () => {
    const { result, run, receive, bridge } = setup()
    await run(() => result.current.start())
    await receive(segment('我们正在讨论分布式换存', { isFinal: true, endMs: 1000 }))
    await receive(segment('怎么保证换存一致性？', { id: 'sentence-two', startMs: 1100, isFinal: true, endMs: 2200 }))
    await run(() => result.current.beginSegmentEdit('sentence-one'))
    await run(() => result.current.editSegment('sentence-one', '我们正在讨论分布式缓存'))
    await run(() => result.current.finishSegmentEdit('sentence-one'))
    await run(() => result.current.beginSegmentEdit('sentence-two'))
    await run(() => result.current.editSegment('sentence-two', '怎么保证缓存一致性？'))
    await run(() => result.current.finishSegmentEdit('sentence-two'))
    await run(() => result.current.answerSegment('sentence-two'))
    expect(bridge.generateAnswer.mock.calls.at(-1)?.[0]).toMatchObject({
      question: '怎么保证缓存一致性？', transcript: '我们正在讨论分布式缓存\n怎么保证缓存一致性？',
    })

    await run(() => result.current.cancel())
    await run(() => result.current.generate())
    expect(bridge.generateAnswer.mock.calls.at(-1)?.[0]).toMatchObject({
      question: '我们正在讨论分布式缓存\n怎么保证缓存一致性？', transcript: '我们正在讨论分布式缓存\n怎么保证缓存一致性？',
    })
    expect(result.current.record.answers.map(answer => answer.question).join('\n')).not.toContain('换存')
  })

  it('automatically saves edits on blur and uses them in history and export', async () => {
    const { result, run, receive, bridge } = setup()
    await run(() => result.current.start())
    await receive(segment('介绍一下卡夫卡', { isFinal: true, endMs: 1000 }))
    await run(() => result.current.beginSegmentEdit('sentence-one'))
    await run(() => result.current.editSegment('sentence-one', '介绍一下 Kafka'))
    await run(() => result.current.finishSegmentEdit('sentence-one'))
    await waitFor(() => expect(result.current.history[0]?.segments[0]).toMatchObject({ text: '介绍一下 Kafka', isEdited: true }))
    expect(bridge.saveSession.mock.calls.at(-1)?.[0].segments[0]).toMatchObject({ text: '介绍一下 Kafka', isEdited: true })
    await run(() => result.current.exportRecord())
    expect(bridge.exportSession.mock.calls.at(-1)?.[0].segments[0]).toMatchObject({ text: '介绍一下 Kafka', isEdited: true })
  })

  it('saves and exports pending final recognition on stop without disturbing an unchanged focused sentence', async () => {
    const { result, run, receive, bridge } = setup()
    await run(() => result.current.start())
    await receive(segment('如何设计换存'))
    await run(() => result.current.beginSegmentEdit('sentence-one'))
    await receive(segment('如何设计缓存一致性？', { isFinal: true, endMs: 2300 }))
    expect(result.current.record.segments[0].text).toBe('如何设计换存')

    await run(() => result.current.stop())
    await waitFor(() => expect(bridge.saveSession.mock.calls.at(-1)?.[0].segments[0]).toMatchObject({
      text: '如何设计缓存一致性？', isFinal: true, endMs: 2300,
    }))
    await waitFor(() => expect(result.current.history[0]?.segments[0]).toMatchObject({ text: '如何设计缓存一致性？', isFinal: true }))
    expect(result.current.record.segments[0].text).toBe('如何设计换存')
    expect(result.current.record.segments[0].isEdited).not.toBe(true)

    await run(() => result.current.exportRecord())
    expect(bridge.exportSession.mock.calls.at(-1)?.[0].segments[0]).toMatchObject({
      text: '如何设计缓存一致性？', isFinal: true, endMs: 2300,
    })
    expect(result.current.record.segments[0].text).toBe('如何设计换存')
  })

  it('drops unfinished edit buffers when starting a new record', async () => {
    const { result, run, receive, setAsrSessionId } = setup()
    await run(() => result.current.start())
    await receive(segment('上一场面试的问题'))
    await run(() => result.current.beginSegmentEdit('sentence-one'))
    await receive(segment('上一场尚未合入的修订', { isFinal: true, endMs: 1600 }))
    await run(() => result.current.stop())
    const previousRecordId = result.current.record.id
    await run(() => result.current.reset())
    expect(result.current.record.id).not.toBe(previousRecordId)
    expect(result.current.record.segments).toEqual([])

    setAsrSessionId('asr-two')
    await run(() => result.current.start())
    // Reusing a segment id in another record must not revive the old record's edit buffer.
    await receive(segment('新会话的问题', { isFinal: true, endMs: 1200 }))
    await run(() => result.current.finishSegmentEdit('sentence-one'))
    expect(result.current.record.segments).toHaveLength(1)
    expect(result.current.record.segments[0]).toMatchObject({ text: '新会话的问题', isFinal: true, endMs: 1200 })
    expect(result.current.record.segments[0].isEdited).not.toBe(true)
  })
})

describe('environment switching and answer reference snapshots', () => {
  it('saves old transcript before entering another environment and clears the old question', async () => {
    const { result, bridge, run, receive } = setup()
    await run(() => result.current.start())
    await receive(segment('旧公司面试问题', { isFinal: true, endMs: 1000 }))
    await run(() => result.current.stop())
    await run(() => result.current.setQuestion('尚未提交的旧问题'))
    const oldId = result.current.record.id
    await run(() => result.current.activateEnvironment('environment-two'))
    expect(bridge.activateEnvironment).toHaveBeenCalledWith('environment-two')
    expect(bridge.saveSession.mock.calls.at(-1)?.[0].segments[0].text).toBe('旧公司面试问题')
    expect(result.current.record.id).not.toBe(oldId)
    expect(result.current.record.segments).toEqual([])
    expect(result.current.question).toBe('')
    await run(() => result.current.generate())
    expect(bridge.generateAnswer).not.toHaveBeenCalled()
  })

  it('keeps the old session and target when history save fails', async () => {
    const { result, bridge, run, receive } = setup()
    await run(() => result.current.start())
    await receive(segment('应保留的问题', { isFinal: true, endMs: 1000 }))
    bridge.saveSession.mockRejectedValue(new Error('保存失败'))
    await run(() => result.current.stop())
    const oldId = result.current.record.id
    await run(async () => {
      await expect(result.current.activateEnvironment('environment-two')).rejects.toThrow('保存失败')
    })
    expect(result.current.record.id).toBe(oldId)
    expect(result.current.record.segments[0].text).toBe('应保留的问题')
    expect(bridge.activateEnvironment).not.toHaveBeenCalled()
  })

  it('blocks environment switches during recording and preserves the running conversation', async () => {
    const { result, run, bridge } = setup()
    await run(() => result.current.start())
    await run(async () => {
      await expect(result.current.activateEnvironment('environment-two')).rejects.toThrow('停止转写')
    })
    expect(bridge.activateEnvironment).not.toHaveBeenCalled()
    expect(result.current.status).toBe('listening')
  })

  it('attaches context only to its matching answer without ending the stream or accepting stale context', async () => {
    const { result, run, bridge, emit } = setup()
    await run(() => result.current.setQuestion('缓存一致性？'))
    await run(() => result.current.generate())
    const id = bridge.generateAnswer.mock.calls[0][0].requestId
    const target = { companyName: '生成时公司', roleName: '后端', jobDescription: '原 JD' }
    const retrieval = { status: 'ready' as const, excerpts: [{ documentId: 'doc', revision: 1, name: '资料.pdf', kind: 'technical' as const, chunkId: 'chunk', text: '缓存一致性资料', pageStart: 1, pageEnd: 1 }] }
    await emit({ kind: 'answer-context', requestId: 'stale', interviewTarget: target, retrieval })
    expect(result.current.record.answers[0].retrieval).toBeUndefined()
    await emit({ kind: 'answer-context', requestId: id, interviewTarget: target, retrieval })
    expect(result.current.busy).toBe(true)
    expect(result.current.record.answers[0].retrieval).toEqual(retrieval)
    await emit({ kind: 'answer-delta', requestId: id, delta: '我会先更新数据库。' })
    await emit({ kind: 'answer-done', requestId: id, cancelled: false })
    expect(result.current.record.answers[0].interviewTarget).toEqual(target)
    await waitFor(() => expect(bridge.saveSession.mock.calls.at(-1)?.[0].answers[0].retrieval).toEqual(retrieval))
    await emit({ kind: 'answer-context', requestId: id, interviewTarget: { ...target, companyName: '后来的公司' }, retrieval })
    expect(result.current.record.answers[0].interviewTarget).toEqual(target)
  })

  it('preserves the old conversation and draft if activation fails', async () => {
    const { result, run, bridge } = setup()
    await run(() => result.current.setQuestion('保留这个草稿'))
    const oldId = result.current.record.id
    bridge.activateEnvironment.mockRejectedValueOnce(new Error('写入失败'))
    await run(async () => { await expect(result.current.activateEnvironment('environment-two')).rejects.toThrow('写入失败') })
    expect(result.current.record.id).toBe(oldId)
    expect(result.current.question).toBe('保留这个草稿')
  })

  it('archives the environment snapshot before modifying its selected materials', async () => {
    const { result, run, receive, bridge } = setup()
    await run(() => result.current.activateEnvironment('environment-one'))
    await run(() => result.current.start())
    await receive(segment('只属于原环境的问题', { isFinal: true, endMs: 1000 }))
    const input = { id: 'environment-one', name: '修改后的环境', interviewType: 'technical' as const, resumeId: null, targetId: null, referenceIds: [] }
    await run(async () => { await expect(result.current.saveEnvironment(input)).rejects.toThrow('停止转写') })
    expect(bridge.saveEnvironment).not.toHaveBeenCalled()
    await run(() => result.current.stop())
    await run(() => result.current.saveEnvironment(input))
    expect(bridge.saveSession.mock.calls.at(-1)?.[0].interviewEnvironment?.name).toBe('原环境')
    expect(result.current.record.segments).toEqual([])
    await run(() => result.current.setQuestion('新的问题'))
    await run(() => result.current.generate())
    expect(bridge.generateAnswer.mock.calls.at(-1)?.[0].environmentId).toBe('environment-one')
    expect(result.current.record.interviewEnvironment?.name).toBe('修改后的环境')
  })

  it('does not treat interview-library notifications as answer completion', async () => {
    const { result, run, emit, bridge } = setup()
    await run(() => result.current.setQuestion('解释数据库索引'))
    await run(() => result.current.generate())
    const requestId = bridge.generateAnswer.mock.calls[0][0].requestId
    await emit({ kind: 'interviews-changed' })
    await emit({ kind: 'settings-changed' })
    expect(result.current.busy).toBe(true)
    await run(async () => { await expect(result.current.activateEnvironment('environment-two')).rejects.toThrow('停止转写和回答') })
    expect(bridge.activateEnvironment).not.toHaveBeenCalled()
    await emit({ kind: 'answer-delta', requestId, delta: '我会先看查询条件。' })
    await emit({ kind: 'answer-done', requestId, cancelled: false })
    expect(result.current.record.answers[0].text).toBe('我会先看查询条件。')
  })
})

describe('actual model input attached to an answer', () => {
  function modelInput(question: string): ModelInputSnapshot {
    return { model: 'test-model', messages: [
      { role: 'system', content: '用第一人称直接回答。' },
      { role: 'user', content: JSON.stringify({ personalContext: '生成时的个人背景', question }) },
    ] }
  }

  it('keeps streaming after its input arrives and saves that input with the completed answer', async () => {
    const { result, run, bridge, emit } = setup()
    await run(() => result.current.setQuestion('缓存一致性？'))
    await run(() => result.current.generate())
    const id = bridge.generateAnswer.mock.calls[0][0].requestId
    const input = modelInput('缓存一致性？')
    await emit({ kind: 'answer-request', requestId: 'stale-request', modelInput: input })
    expect(result.current.record.answers[0].modelInput).toBeUndefined()
    await emit({ kind: 'answer-request', requestId: id, modelInput: input })
    expect(result.current.busy).toBe(true)
    expect(result.current.record.answers[0]).toMatchObject({ modelInput: input, status: 'streaming', text: '' })
    expect(bridge.saveSession).not.toHaveBeenCalled()

    await emit({ kind: 'answer-delta', requestId: 'stale-request', delta: '过期内容', answerStrategy: 'open' })
    expect(result.current.record.answers[0].answerStrategy).toBeUndefined()
    await emit({ kind: 'answer-delta', requestId: id, delta: '我会先更新数据库，', answerStrategy: 'scenario' })
    expect(result.current.record.answers[0].answerStrategy).toBe('scenario')
    expect(result.current.busy).toBe(true)
    await emit({ kind: 'answer-delta', requestId: id, delta: '再删除缓存。' })
    await emit({ kind: 'answer-done', requestId: id, cancelled: false })
    expect(result.current.busy).toBe(false)
    expect(result.current.record.answers[0]).toMatchObject({ modelInput: input, status: 'complete', text: '我会先更新数据库，再删除缓存。' })
    await waitFor(() => expect(bridge.saveSession.mock.calls.at(-1)?.[0].answers[0]).toMatchObject({
      modelInput: input, answerStrategy: 'scenario', text: '我会先更新数据库，再删除缓存。',
    }))
    await emit({ kind: 'answer-request', requestId: id, modelInput: modelInput('完成后的过期输入') })
    expect(result.current.record.answers[0].modelInput).toEqual(input)
  })

  it('keeps superseded input on its original answer and ignores stale events for the new request', async () => {
    const { result, run, bridge, emit } = setup()
    await run(() => result.current.setQuestion('第一个问题'))
    await run(() => result.current.generate())
    const firstId = bridge.generateAnswer.mock.calls[0][0].requestId
    const firstInput = modelInput('第一个问题')
    await emit({ kind: 'answer-request', requestId: firstId, modelInput: firstInput })
    await emit({ kind: 'answer-delta', requestId: firstId, delta: '先前部分回答' })
    await run(() => result.current.setQuestion('第二个问题'))
    await run(() => result.current.generate())
    const secondId = bridge.generateAnswer.mock.calls[1][0].requestId
    await emit({ kind: 'answer-request', requestId: firstId, modelInput: modelInput('过期输入') })
    await emit({ kind: 'answer-delta', requestId: firstId, delta: '过期回答' })
    await emit({ kind: 'answer-done', requestId: firstId, cancelled: true })
    expect(result.current.busy).toBe(true)
    expect(result.current.record.answers[0]).toMatchObject({ modelInput: firstInput, text: '先前部分回答', status: 'cancelled' })
    expect(result.current.record.answers[1].modelInput).toBeUndefined()

    const secondInput = modelInput('第二个问题')
    await emit({ kind: 'answer-request', requestId: secondId, modelInput: secondInput })
    await emit({ kind: 'answer-delta', requestId: secondId, delta: '第二个回答' })
    await emit({ kind: 'answer-done', requestId: secondId, cancelled: false })
    await waitFor(() => expect(bridge.saveSession.mock.calls.at(-1)?.[0].answers.map(answer => answer.modelInput)).toEqual([firstInput, secondInput]))
    expect(result.current.record.answers[1].text).toBe('第二个回答')
  })

  it.each(['error', 'cancelled'] as const)('keeps the submitted input available when an answer is %s', async (status) => {
    const { result, run, bridge, emit } = setup()
    await run(() => result.current.setQuestion('解释一下缓存'))
    await run(() => result.current.generate())
    const id = bridge.generateAnswer.mock.calls[0][0].requestId
    const input = modelInput('解释一下缓存')
    await emit({ kind: 'answer-request', requestId: id, modelInput: input })
    await emit({ kind: 'answer-delta', requestId: id, delta: '已经返回的文字' })
    if (status === 'error') await emit({ kind: 'answer-error', requestId: id, message: '服务暂时不可用' })
    else await run(() => result.current.cancel())
    expect(result.current.busy).toBe(false)
    expect(result.current.record.answers[0]).toMatchObject({ status, modelInput: input, text: '已经返回的文字' })
    await waitFor(() => expect(bridge.saveSession.mock.calls.at(-1)?.[0].answers[0]).toMatchObject({ status, modelInput: input }))
  })
})


describe('final session snapshot on authentication gate unmount', () => {
  it('preserves completed answers and finalizes partial output/input as cancelled even if the old IPC rejects later', async () => {
    const { result, bridge, run, emit, unmount } = setup()
    await run(() => result.current.setQuestion('已完成的问题'))
    await run(() => result.current.generate())
    const first = bridge.generateAnswer.mock.calls[0][0].requestId
    await emit({ kind: 'answer-delta', requestId: first, delta: '完整回答' })
    await emit({ kind: 'answer-done', requestId: first, cancelled: false })
    let rejectRequest: (error: Error) => void = () => undefined
    bridge.generateAnswer.mockImplementationOnce(() => new Promise<void>((_resolve, reject) => { rejectRequest = reject }))
    await run(() => result.current.setQuestion('还在生成的问题'))
    let pending: Promise<void> = Promise.resolve()
    await run(() => { pending = result.current.generate() })
    const second = bridge.generateAnswer.mock.calls[1][0].requestId
    const modelInput: ModelInputSnapshot = { model: 'actual-model', messages: [{ role: 'user', content: '本次发送的完整问题' }] }
    await emit({ kind: 'answer-request', requestId: second, modelInput })
    await emit({ kind: 'answer-delta', requestId: second, delta: '已收到的部分回答' })
    unmount()
    await waitFor(() => expect(bridge.saveSession.mock.calls.at(-1)?.[0].answers.map(answer => answer.status)).toEqual(['complete', 'cancelled']))
    const final = bridge.saveSession.mock.calls.at(-1)?.[0]
    expect(final?.answers[1]).toMatchObject({ text: '已收到的部分回答', modelInput, status: 'cancelled' })
    expect(bridge.cancelAnswer).toHaveBeenCalledOnce()
    const writes = bridge.saveSession.mock.calls.length
    await act(async () => { rejectRequest(new Error('退出后返回的过期网络错误')); await pending })
    expect(bridge.saveSession).toHaveBeenCalledTimes(writes)
    expect((await bridge.getHistory())[0].answers[1].status).toBe('cancelled')
  })
})

describe('forced sign-out draft handshake', () => {
  it('stages the latest interrupted answer locally before the workbench is unmounted', async () => {
    const { result, bridge, run, emit } = setup()
    await run(() => result.current.setQuestion('如何处理并发登录？'))
    await run(() => result.current.generate())
    const requestId = result.current.record.answers[0].id
    await emit({ kind: 'answer-delta', requestId, delta: '可以使用数据库事务' })
    await emit({ kind: 'session-stopping', nonce: 'shutdown-nonce' })
    await waitFor(() => expect(bridge.stageSessionForLogout).toHaveBeenCalledWith('shutdown-nonce', expect.objectContaining({
      answers: expect.arrayContaining([expect.objectContaining({ text: '可以使用数据库事务', status: 'cancelled' })])
    })))
  })
})


describe('audio source shortcut', () => {
  it('automatically answers finalized microphone speech after the configured pause', async () => {
    const { result, bridge, run, receive } = setup(true)
    await run(() => result.current.setSource('microphone'))
    await run(() => result.current.start())
    await receive(segment('先做个简单的自我介绍'))
    await run(() => { vi.advanceTimersByTime(3000) })
    expect(bridge.generateAnswer).not.toHaveBeenCalled()
    await receive(segment('先做个简单的自我介绍。', { isFinal: true }))
    await run(() => { vi.advanceTimersByTime(1499) })
    expect(bridge.generateAnswer).not.toHaveBeenCalled()
    await run(() => { vi.advanceTimersByTime(1) })
    expect(bridge.generateAnswer).toHaveBeenCalledTimes(1)
    expect(bridge.generateAnswer.mock.calls[0][0].question).toBe('先做个简单的自我介绍。')
    await run(() => { vi.advanceTimersByTime(5000) })
    expect(bridge.generateAnswer).toHaveBeenCalledTimes(1)
  })
  it('filters pure microphone acknowledgements and respects disabling automatic answers', async () => {
    const { result, bridge, run, receive } = setup(true)
    await run(() => result.current.setSource('microphone'))
    await run(() => result.current.start())
    await receive(segment('嗯，好的。', { isFinal: true }))
    await run(() => { vi.advanceTimersByTime(2000) })
    expect(bridge.generateAnswer).not.toHaveBeenCalled()
    await run(() => result.current.setAutoAnswer({ enabled: false, pauseMs: 1500 }))
    await receive(segment('介绍一下你的项目。', { id: 'disabled-question', isFinal: true }))
    await run(() => { vi.advanceTimersByTime(2000) })
    expect(bridge.generateAnswer).not.toHaveBeenCalled()
    await run(() => result.current.setAutoAnswer({ enabled: true, pauseMs: 1500 }))
    await run(() => { vi.advanceTimersByTime(2000) })
    expect(bridge.generateAnswer).not.toHaveBeenCalled()
    await receive(segment('怎么设计缓存？', { id: 'enabled-question', isFinal: true }))
    await run(() => { vi.advanceTimersByTime(1500) })
    expect(bridge.generateAnswer).toHaveBeenCalledTimes(1)
    expect(bridge.generateAnswer.mock.calls[0][0].question).toBe('怎么设计缓存？')
  })
  it.each(['system', 'microphone'] as const)('drops the pending %s question on switching and answers only fresh speech', async source => {
    const { result, bridge, run, receive, emit, setAsrSessionId } = setup(true)
    await run(() => result.current.setSource(source))
    await run(() => result.current.start())
    await receive(segment('上一音源的问题', { id: 'old-question', isFinal: true }))
    await run(() => { vi.advanceTimersByTime(1499) })
    setAsrSessionId('new-audio-session')
    await emit({ kind: 'shortcut', action: 'toggle-source' })
    await emit({ kind: 'transcript', sessionId: 'asr-one', segment: segment('迟到的旧音源问题', { id: 'late-old', isFinal: true }) })
    await run(() => { vi.advanceTimersByTime(2000) })
    expect(bridge.generateAnswer).not.toHaveBeenCalled()
    await emit({ kind: 'transcript', sessionId: 'new-audio-session', segment: segment('当前音源的新问题', { id: 'new-question', isFinal: true }) })
    await run(() => { vi.advanceTimersByTime(1500) })
    expect(bridge.generateAnswer).toHaveBeenCalledTimes(1)
    expect(bridge.generateAnswer.mock.calls[0][0].question).toBe('当前音源的新问题')
  })
  it('toggles the selected source in both directions while idle without starting or answering', async () => {
    const { result, bridge, run } = setup()
    await run(() => result.current.setSource('microphone'))
    expect(result.current.source).toBe('microphone')
    await run(() => result.current.setSource('system'))
    expect(result.current.source).toBe('system')
    expect(bridge.startAsr).not.toHaveBeenCalled()
    expect(bridge.generateAnswer).not.toHaveBeenCalled()
  })
  it('stops then restarts a listening stream with the new source without generating an answer', async () => {
    const { result, bridge, run } = setup()
    await run(() => result.current.start())
    expect(result.current.status).toBe('listening')
    await run(() => result.current.setSource('microphone'))
    expect(result.current.source).toBe('microphone')
    expect(result.current.status).toBe('listening')
    await run(() => result.current.setSource('system'))
    expect(result.current.source).toBe('system')
    expect(bridge.stopAsr).toHaveBeenCalledTimes(2)
    expect(bridge.startAsr).toHaveBeenCalledTimes(3)
    expect(bridge.generateAnswer).not.toHaveBeenCalled()
  })
  it('does not restart when the old ASR stop fails', async () => {
    const { result, bridge, run } = setup()
    await run(() => result.current.start())
    bridge.stopAsr.mockRejectedValueOnce(new Error('结束转写失败'))
    await run(() => result.current.setSource('microphone'))
    expect(result.current.source).toBe('system')
    expect(result.current.status).toBe('idle')
    expect(result.current.error).toContain('结束转写失败')
    expect(bridge.startAsr).toHaveBeenCalledTimes(1)
  })
})

it('ignores shortcut actions while the recorder has focus', async () => {
  const { result, bridge, emit } = setup(true)
  const recorder = document.createElement('input')
  recorder.setAttribute('data-shortcut-recorder', 'true')
  document.body.append(recorder)
  try {
    recorder.focus()
    await emit({ kind: 'shortcut', action: 'toggle-source' })
    await emit({ kind: 'shortcut', action: 'answer' })
    expect(result.current.source).toBe('system')
    expect(bridge.generateAnswer).not.toHaveBeenCalled()
    recorder.blur()
    await emit({ kind: 'shortcut', action: 'toggle-source' })
    expect(result.current.source).toBe('microphone')
  } finally { recorder.remove() }
})

it('routes toggle-source events independently of answer shortcuts', async () => {
  const { result, bridge, emit } = setup()
  await emit({ kind: 'shortcut', action: 'toggle-source' })
  expect(result.current.source).toBe('microphone')
  await emit({ kind: 'shortcut', action: 'toggle-source' })
  expect(result.current.source).toBe('system')
  expect(bridge.startAsr).not.toHaveBeenCalled()
  expect(bridge.generateAnswer).not.toHaveBeenCalled()
})
it('keeps the newly selected source and exposes device failure without silently reverting', async () => {
  const { result, bridge, run } = setup()
  await run(() => result.current.start())
  bridge.startAsr.mockRejectedValueOnce(new Error('麦克风不可用'))
  await run(() => result.current.setSource('microphone'))
  expect(result.current.source).toBe('microphone')
  expect(result.current.status).toBe('error')
  expect(result.current.error).toContain('麦克风不可用')
  expect(bridge.generateAnswer).not.toHaveBeenCalled()
})
it('does not reopen ASR if the interview ends during a source switch', async () => {
  const { result, bridge, run, emit } = setup()
  await run(() => result.current.start())
  let finish: () => void = () => undefined
  bridge.stopAsr.mockImplementationOnce(() => new Promise<undefined>(resolve => { finish = () => resolve(undefined) }))
  let changing: Promise<void> = Promise.resolve()
  await act(async () => { changing = result.current.setSource('microphone'); await Promise.resolve() })
  await emit({ kind: 'wallet-changed', wallet: { availableSeconds: 0, version: 1, serverTime: new Date().toISOString(), session: null } })
  await act(async () => { finish(); await changing })
  expect(bridge.startAsr).toHaveBeenCalledTimes(1)
  expect(result.current.status).toBe('idle')
})


describe('screenshot algorithm conversations', () => {
  it('recognizes a full-screen question and directly generates a language-specific algorithm answer', async () => {
    const { result, bridge, emit, run } = setup()
    await emit({ kind: 'shortcut', action: 'screenshot' })
    await waitFor(() => expect(bridge.generateAnswer).toHaveBeenCalledTimes(1))
    const first = bridge.generateAnswer.mock.calls[0][0]
    expect(first).toMatchObject({ question: '给定整数数组，返回两数之和的下标。', mode: 'algorithm', language: 'Python', transcript: '' })
    expect(result.current.record.answers[0]).toMatchObject({ mode: 'algorithm', language: 'Python', algorithmRootId: first.requestId })
    await emit({ kind: 'answer-delta', requestId: first.requestId, delta: '使用哈希表。' })
    await emit({ kind: 'answer-done', requestId: first.requestId, cancelled: false })
    await run(() => result.current.setQuestion('换成 Java'))
    await run(() => result.current.generate())
    expect(bridge.generateAnswer.mock.calls[1][0]).toMatchObject({ mode: 'algorithm', transcript: '', question: '换成 Java' })
    expect(bridge.generateAnswer.mock.calls[1][0].algorithmContext).toContain('使用哈希表')
    expect(bridge.recognizeScreenshot).toHaveBeenCalledTimes(1)
  })

  it('ignores late recognition after cancellation and coalesces repeated shortcuts', async () => {
    const { result, bridge, emit, run } = setup()
    let complete: (value: { question: string; language: 'Python' }) => void = () => undefined
    bridge.recognizeScreenshot.mockImplementation(() => new Promise(resolve => { complete = resolve }))
    await emit({ kind: 'shortcut', action: 'screenshot' })
    await emit({ kind: 'shortcut', action: 'screenshot' })
    expect(bridge.recognizeScreenshot).toHaveBeenCalledTimes(1)
    expect(result.current.record.answers[0].question).toContain('正在识别')
    await run(() => result.current.cancel())
    await run(async () => { complete({ question: '晚到题目', language: 'Python' }); await Promise.resolve() })
    expect(bridge.generateAnswer).not.toHaveBeenCalled()
    expect(result.current.record.answers[0].status).toBe('cancelled')
  })

  it('shows recognition errors without sending an invented problem to the answer model', async () => {
    const { result, bridge, emit } = setup()
    bridge.recognizeScreenshot.mockRejectedValue(new Error('请配置截图识别模型'))
    await emit({ kind: 'shortcut', action: 'screenshot' })
    await waitFor(() => expect(result.current.record.answers[0].status).toBe('error'))
    expect(result.current.record.answers[0].error).toContain('请配置截图识别模型')
    expect(bridge.generateAnswer).not.toHaveBeenCalled()
  })
})

describe('live question preview', () => {
  async function previewSession() {
    const fixture = setup()
    await fixture.run(() => fixture.result.current.setAutoAnswer({ enabled: false, pauseMs: 1500 }))
    await fixture.run(() => fixture.result.current.start())
    return fixture
  }

  it('retains finalized opening sentences while later speech grows and is corrected with automatic answers off', async () => {
    const { result, bridge, receive } = await previewSession()
    await receive(segment('请介绍员工助手项目。', { isFinal: true, endMs: 1000 }))
    const openingId = result.current.questionPreview?.id
    await receive(segment('遇到', { id: 'sentence-two', startMs: 1100 }))
    expect(result.current.questionPreview?.text).toBe('请介绍员工助手项目。\n遇到')
    await receive(segment('遇到哪些南点', { id: 'sentence-two', startMs: 1100 }))
    await receive(segment('遇到哪些难点？', { id: 'sentence-two', startMs: 1100, endMs: 2200, isFinal: true }))
    expect(result.current.questionPreview?.text).toBe('请介绍员工助手项目。\n遇到哪些难点？')
    expect(result.current.questionPreview?.id).toBe(openingId)
    expect(bridge.generateAnswer).not.toHaveBeenCalled()
  })

  it('consumes every submitted automatic fragment, rejects their late revisions and allows the same words with a new id', async () => {
    const { result, bridge, run, receive } = setup(true)
    await run(() => result.current.start())
    await receive(segment('请介绍项目。', { isFinal: true, endMs: 1000 }))
    await receive(segment('其中的难点', { id: 'sentence-two', startMs: 1100 }))
    await run(() => { vi.advanceTimersByTime(3000) })
    expect(bridge.generateAnswer).not.toHaveBeenCalled()
    expect(result.current.questionPreview?.text).toBe('请介绍项目。\n其中的难点')
    await receive(segment('其中的难点是什么？', { id: 'sentence-two', startMs: 1100, endMs: 2100, isFinal: true }))
    await receive(segment('嗯。', { id: 'feedback', startMs: 2200, endMs: 2300, isFinal: true }))
    await run(() => { vi.advanceTimersByTime(1500) })
    expect(bridge.generateAnswer).toHaveBeenCalledTimes(1)
    expect(bridge.generateAnswer.mock.calls[0][0].question).toBe('请介绍项目。\n其中的难点是什么？')
    expect(result.current.questionPreview).toBeUndefined()
    await receive(segment('请介绍这个项目。', { isFinal: true, endMs: 1000 }))
    await receive(segment('其中难点有哪些？', { id: 'sentence-two', startMs: 1100, endMs: 2100, isFinal: true }))
    await receive(segment('嗯，好的。', { id: 'feedback', startMs: 2200, endMs: 2300, isFinal: true }))
    expect(result.current.questionPreview).toBeUndefined()
    await receive(segment('请介绍项目。', { id: 'next-question', startMs: 2400 }))
    expect(result.current.questionPreview?.text).toBe('请介绍项目。')
  })

  it('preserves unrelated speech when a typed question is submitted and when its answer is cancelled', async () => {
    const { result, run, receive } = await previewSession()
    await receive(segment('面试官仍在补充的问题。', { isFinal: true, endMs: 1000 }))
    await run(() => result.current.setQuestion('另外手动输入的问题'))
    await run(() => result.current.generate())
    expect(result.current.questionPreview?.text).toBe('面试官仍在补充的问题。')
    await receive(segment('还需要结合实际项目', { id: 'sentence-two', startMs: 1100 }))
    await run(() => result.current.cancel())
    expect(result.current.questionPreview?.text).toBe('面试官仍在补充的问题。\n还需要结合实际项目')
  })

  it('consumes only the selected sentence when answering a transcript sentence', async () => {
    const { result, run, receive } = await previewSession()
    await receive(segment('第一句问题。', { isFinal: true, endMs: 1000 }))
    await receive(segment('第二句还在继续', { id: 'sentence-two', startMs: 1100 }))
    await run(() => result.current.answerSegment('sentence-one'))
    expect(result.current.questionPreview?.text).toBe('第二句还在继续')
    await receive(segment('第一句修订。', { isFinal: true, endMs: 1000 }))
    expect(result.current.questionPreview?.text).toBe('第二句还在继续')
  })

  it('finishes the whole preview round on empty-input generation while preserving the latest-four question selection', async () => {
    const { result, bridge, run, receive } = await previewSession()
    const texts = ['A前置背景。', 'B业务场景。', 'C设计方案。', 'D方案取舍。', 'E如何验证？']
    for (const [index, text] of texts.entries()) {
      await receive(segment(text, { id: `round-${index}`, startMs: index * 1000, endMs: (index + 1) * 1000, isFinal: true }))
    }
    expect(result.current.questionPreview?.text).toBe(texts.join('\n'))
    expect(result.current.question).toBe('')
    await run(() => result.current.generate())
    expect(bridge.generateAnswer.mock.calls[0][0].question).toBe(texts.slice(-4).join('\n'))
    expect(result.current.questionPreview).toBeUndefined()
    await receive(segment('A前置背景的晚到修订。', { id: 'round-0', startMs: 0, endMs: 1000, isFinal: true }))
    expect(result.current.questionPreview).toBeUndefined()
    await receive(segment('F下一轮的新问题', { id: 'next-round', startMs: 5000 }))
    expect(result.current.questionPreview?.text).toBe('F下一轮的新问题')
  })

  it('consumes assembled source ids after the user rewrites the draft while retaining speech not added to it', async () => {
    const { result, bridge, run, receive } = await previewSession()
    await receive(segment('第一段问题。', { isFinal: true, endMs: 1000 }))
    await receive(segment('第二段问题。', { id: 'sentence-two', startMs: 1100, endMs: 2000, isFinal: true }))
    await run(() => {
      result.current.appendSegmentToQuestion('sentence-one')
      result.current.appendSegmentToQuestion('sentence-two')
    })
    await receive(segment('第三段尚未加入', { id: 'sentence-three', startMs: 2100 }))
    await run(() => result.current.setQuestion('用户重新整理后的完整问题'))
    await run(() => result.current.generate())
    expect(bridge.generateAnswer.mock.calls[0][0].question).toBe('用户重新整理后的完整问题')
    expect(result.current.questionPreview?.text).toBe('第三段尚未加入')
    await receive(segment('第二段晚到修订。', { id: 'sentence-two', startMs: 1100, endMs: 2000, isFinal: true }))
    expect(result.current.questionPreview?.text).toBe('第三段尚未加入')
  })

  it('does not consume speech when generation is rejected before a request is created', async () => {
    const { result, bridge, run, receive } = await previewSession()
    await receive(segment('配置好模型后再回答。', { isFinal: true, endMs: 1000 }))
    const settings = await bridge.getSettings()
    settings.llm.hasApiKey = false
    await run(() => result.current.generate())
    expect(bridge.generateAnswer).not.toHaveBeenCalled()
    expect(result.current.questionPreview?.text).toBe('配置好模型后再回答。')
  })

  it('preserves unrelated speech through screenshot recognition and algorithm follow-up', async () => {
    const { result, bridge, run, receive, emit } = await previewSession()
    await receive(segment('未提交的面试官口述问题', { isFinal: true, endMs: 1000 }))
    await emit({ kind: 'shortcut', action: 'screenshot' })
    await waitFor(() => expect(bridge.generateAnswer).toHaveBeenCalledTimes(1))
    expect(result.current.questionPreview?.text).toBe('未提交的面试官口述问题')
    const first = bridge.generateAnswer.mock.calls[0][0]
    await emit({ kind: 'answer-done', requestId: first.requestId, cancelled: false })
    await run(() => result.current.setQuestion('请改成 Java'))
    await run(() => result.current.generate())
    expect(bridge.generateAnswer.mock.calls[1][0].mode).toBe('algorithm')
    expect(result.current.questionPreview?.text).toBe('未提交的面试官口述问题')
  })

  it('uses the edited transcript and does not restore superseded recognition in the preview', async () => {
    const { result, run, receive } = await previewSession()
    await receive(segment('如何设计换存'))
    await receive(segment('怎样保证一致性', { id: 'sentence-two', startMs: 1100 }))
    await run(() => result.current.beginSegmentEdit('sentence-one'))
    await run(() => result.current.editSegment('sentence-one', '如何设计 Redis 缓存？'))
    await receive(segment('如何设计缓存系统？', { isFinal: true, endMs: 1000 }))
    expect(result.current.questionPreview?.text).toBe('如何设计 Redis 缓存？\n怎样保证一致性')
    await run(() => result.current.finishSegmentEdit('sentence-one'))
    expect(result.current.questionPreview?.text).toBe('如何设计 Redis 缓存？\n怎样保证一致性')
  })

  it.each(['restart', 'source'] as const)('starts a fresh preview on successful %s and ignores the previous ASR connection', async action => {
    const { result, run, receive, emit, setAsrSessionId } = await previewSession()
    await receive(segment('上次采集的未提交问题。', { isFinal: true, endMs: 1000 }))
    if (action === 'restart') {
      await run(() => result.current.stop())
      expect(result.current.questionPreview?.text).toBe('上次采集的未提交问题。')
    }
    setAsrSessionId('asr-two')
    if (action === 'restart') await run(() => result.current.start())
    else await run(() => result.current.setSource('microphone'))
    expect(result.current.questionPreview).toBeUndefined()
    await emit({ kind: 'transcript', sessionId: 'asr-one', segment: segment('上一连接晚到的文字') })
    expect(result.current.questionPreview).toBeUndefined()
    await receive(segment('新的采集问题', { id: 'new-stream-question' }))
    expect(result.current.questionPreview?.text).toBe('新的采集问题')
    expect(result.current.record.segments[0].text).toBe('上次采集的未提交问题。')
  })

  it.each(['restart', 'source'] as const)('keeps the previous preview when a new %s fails to start', async action => {
    const { result, bridge, run, receive } = await previewSession()
    await receive(segment('启动失败后也应保留的问题。', { isFinal: true, endMs: 1000 }))
    if (action === 'restart') await run(() => result.current.stop())
    bridge.startAsr.mockRejectedValueOnce(new Error('合成语音连接失败'))
    if (action === 'restart') await run(() => result.current.start())
    else await run(() => result.current.setSource('microphone'))
    expect(result.current.status).toBe('error')
    expect(result.current.questionPreview?.text).toBe('启动失败后也应保留的问题。')
  })

  it.each(['reset', 'environment', 'delete'] as const)('clears the preview with %s and keeps reused ids isolated to the new record', async action => {
    const { result, run, receive, emit, setAsrSessionId } = await previewSession()
    await receive(segment('旧记录的问题。', { isFinal: true, endMs: 1000 }))
    await run(() => result.current.stop())
    if (action === 'reset') await run(() => result.current.reset())
    else if (action === 'environment') await run(() => result.current.activateEnvironment('environment-two'))
    else await run(() => result.current.removeSession(result.current.record.id))
    expect(result.current.questionPreview).toBeUndefined()
    await emit({ kind: 'transcript', sessionId: 'asr-one', segment: segment('旧记录晚到的问题。', { isFinal: true, endMs: 1000 }) })
    expect(result.current.questionPreview).toBeUndefined()
    setAsrSessionId('asr-two')
    await run(() => result.current.start())
    await receive(segment('只属于新记录的问题'))
    expect(result.current.questionPreview?.text).toBe('只属于新记录的问题')
  })
})
