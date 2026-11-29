import { cn } from '../lib/cn'
import { Collapse } from './ui/collapsible'
import { useState } from 'react'
import { ArrowDown, Check, Copy, Sparkle } from '@phosphor-icons/react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { Answer } from '../../../shared/types'
import { isQuestionExtraction } from '../../../shared/question-rewrite'
import { Badge } from './ui/badge'
import { IconButton } from './ui/button'
import ReferenceSources from './ReferenceSources'
import ModelInputDetails from './ModelInputDetails'
import QuestionRewriteDetails from './QuestionRewriteDetails'
import { inlineErrorClass } from '../lib/form'

interface AnswerCardProps { answer: Answer; index: number; compact?: boolean }
const markdownPlugins = [remarkGfm]
export default function AnswerCard({ answer, index, compact = false }: AnswerCardProps) {
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState(false)
  const generationStatus = answer.preparationStage === 'question-rewrite' ? '正在整理问题'
    : answer.preparationStage === 'retrieval' ? '正在检索资料' : '正在生成'
  const rewrite = compact ? answer.questionRewrite : undefined
  const generatedQuestions = rewrite?.status === 'rewritten'
    ? isQuestionExtraction(rewrite) ? rewrite.questions : rewrite.question ? [{ id: 'q1', question: rewrite.question }] : []
    : []
  const showStrategy = answer.mode !== 'algorithm' && (answer.status === 'streaming' || answer.status === 'complete')
  const strategy = answer.answerStrategy
  const replyLabel = <span className="inline-flex items-center gap-[7px]">
    <span>{answer.mode === 'algorithm' ? '算法解答' : '口语回答'}</span>
    {showStrategy && (strategy === 'scenario' || strategy === 'open') &&
      <Badge className="rounded-[5px] border-0 bg-accent-subtle px-[7px] font-sans text-[11px]/[18px] text-accent-text">{strategy === 'scenario' ? '场景题' : '开放题'}</Badge>}
  </span>
  async function handleCopy() {
    try { await navigator.clipboard.writeText(answer.text); setCopied(true); setCopyError(false) }
    catch { setCopyError(true) }
  }
  const originalQuestion = <h3 className={cn('font-semibold whitespace-pre-wrap [overflow-wrap:anywhere]', compact ? 'compact-answer__question-bubble' : 'text-sm leading-[1.75]', generatedQuestions.length > 0 && 'compact-answer__question-bubble--linked')}>{answer.question}</h3>
  const question = <header className={cn(compact ? 'compact-answer__question mt-4' : 'mb-5 flex items-start gap-3')}>
      {compact ? <p className="text-xs font-medium text-text-secondary">当前问题</p> : <Badge className="border-transparent bg-success-subtle font-mono text-[10px] text-success">Q{String(index).padStart(2, '0')}</Badge>}
      {generatedQuestions.length > 0 ? <div className="compact-answer__question-pair">
        <ol className="compact-answer__generated compact-answer__generated-bubble" aria-label="整理后的问题" aria-live="polite">
          {generatedQuestions.map(value => <li key={value.id}>{value.question}</li>)}
        </ol>
        <ArrowDown className="compact-answer__question-connector" aria-hidden="true" />
        {originalQuestion}
      </div> : originalQuestion}
    </header>
  return <article data-answer-id={answer.id} className={cn(compact ? 'compact-answer' : 'border-b border-border p-5 animate-fade-in wide:px-8 wide:py-6')} aria-label={`回答 ${index}`}>
    {!compact && question}
    {import.meta.env.DEV && !compact && <ModelInputDetails modelInput={answer.modelInput} pending={answer.status === 'streaming'} />}
    {compact && <p className="compact-answer__label">{replyLabel}</p>}
    <div className={compact ? 'compact-answer__reply' : undefined}>
    <div className={cn('mb-3 flex min-h-[30px] items-center gap-2 text-xs', compact ? 'compact-answer__status text-text-secondary' : 'text-success')}>{!compact && <Sparkle size={15} aria-hidden="true" />}{!compact && replyLabel}<span aria-live="polite" className={compact ? 'text-xs text-text-secondary' : 'ml-auto text-[10px] text-text-muted'}>{answer.status === 'streaming' ? answer.mode === 'algorithm' && answer.question === '正在识别屏幕中的算法题…' ? '正在识别题目' : generationStatus : answer.status === 'cancelled' ? '已停止' : answer.status === 'error' ? '生成失败' : '已完成'}</span>
      {answer.text && <IconButton className={compact ? 'ml-auto' : undefined} aria-label={copied ? '已复制回答' : '复制回答'} title={copied ? '已复制回答' : '复制回答'} onClick={() => void handleCopy()}>{copied ? <Check /> : <Copy />}</IconButton>}</div>
    <div className={cn(compact ? 'compact-answer__body' : 'text-[15px] leading-[1.9]', ' [overflow-wrap:anywhere] [&_a]:text-success [&_blockquote]:mb-3 [&_blockquote]:border-l-2 [&_blockquote]:border-border-strong [&_blockquote]:pl-3 [&_blockquote]:text-text-secondary [&_code]:rounded-[3px] [&_code]:bg-canvas [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_h1]:mt-4 [&_h1]:mb-2 [&_h2]:mt-4 [&_h2]:mb-2 [&_h3]:mt-4 [&_h3]:mb-2 [&_h4]:mt-4 [&_h4]:mb-2 [&_li]:marker:text-text-muted [&_ol]:mb-3 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-3 [&_pre]:mb-3 [&_pre]:overflow-auto [&_pre]:rounded-chip [&_pre]:bg-canvas [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_table]:mb-3 [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto [&_td]:border [&_td]:border-border [&_td]:p-2 [&_th]:border [&_th]:border-border [&_th]:p-2 [&_ul]:mb-3 [&_ul]:list-disc [&_ul]:pl-5')}><ReactMarkdown remarkPlugins={markdownPlugins} skipHtml>{answer.text}</ReactMarkdown>
      {answer.status === 'streaming' && <span className="inline-flex min-h-[22px] items-center gap-1 [&>span]:size-1 [&>span]:animate-pulse-dot [&>span]:rounded-full [&>span]:bg-success [&>span:nth-child(2)]:[animation-delay:.2s] [&>span:nth-child(3)]:[animation-delay:.4s]" aria-label="模型正在生成"><span /><span /><span /></span>}
      {!answer.text && answer.status === 'cancelled' && <p className="mb-0 text-xs text-text-muted">已停止本次生成。</p>}</div>
    {answer.error && <p className={inlineErrorClass} role="alert">{answer.error}</p>}
    {copyError && <p className={inlineErrorClass}>无法访问剪贴板，请选择文字复制。</p>}
    </div>
    {compact && question}
    {import.meta.env.DEV && answer.questionRewrite && <QuestionRewriteDetails original={answer.question} result={answer.questionRewrite} retrieval={answer.retrieval} />}
    {import.meta.env.DEV && compact && <Collapse summary="本次发送内容" className="compact-answer__details mt-2 border-0 px-0 py-1"><ModelInputDetails modelInput={answer.modelInput} pending={answer.status === 'streaming'} /></Collapse>}
    {import.meta.env.DEV && answer.retrieval && <ReferenceSources retrieval={answer.retrieval} />}
  </article>
}
