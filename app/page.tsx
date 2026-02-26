'use client'

import React, { useState, useCallback, useMemo } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import { cn } from '@/lib/utils'

import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { Separator } from '@/components/ui/separator'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'

import { FiPlus, FiTrash2, FiCalendar, FiClock, FiCheckCircle, FiAlertTriangle, FiLayout, FiCheckSquare, FiRefreshCw, FiChevronRight, FiFlag, FiArrowLeft, FiZap, FiList } from 'react-icons/fi'

// ==================== TYPES ====================

interface Task {
  id: string
  title: string
  deadline: string
  duration: string
  priority: 'Low' | 'Medium' | 'High'
  notes: string
  completed: boolean
  completedAt?: string
}

interface TimeBlock {
  start_time: string
  end_time: string
  task_title: string
  duration: string
  priority: string
  notes: string
}

interface ScheduleDay {
  day: string
  date: string
  time_blocks: TimeBlock[]
}

interface ScheduleResult {
  schedule: ScheduleDay[]
  warnings: string[]
  summary: string
}

// ==================== CONSTANTS ====================

const AGENT_ID = '69a07e9773b17ba690631752'

const SAMPLE_TASKS: Task[] = [
  {
    id: 's1',
    title: 'Quarterly Financial Report',
    deadline: '2026-02-27T17:00',
    duration: '2h',
    priority: 'High',
    notes: 'Include Q4 metrics and projections for next quarter',
    completed: false,
  },
  {
    id: 's2',
    title: 'Team Standup Preparation',
    deadline: '2026-02-27T09:00',
    duration: '15m',
    priority: 'Medium',
    notes: 'Prepare sprint progress summary and blockers',
    completed: false,
  },
  {
    id: 's3',
    title: 'Client Proposal Draft',
    deadline: '2026-02-28T12:00',
    duration: '4h',
    priority: 'High',
    notes: 'Draft proposal for the Meridian project scope',
    completed: false,
  },
  {
    id: 's4',
    title: 'Update Documentation',
    deadline: '2026-02-28T18:00',
    duration: '1h',
    priority: 'Low',
    notes: 'Update API docs for v2.3 release',
    completed: false,
  },
  {
    id: 's5',
    title: 'Code Review: Auth Module',
    deadline: '2026-02-27T14:00',
    duration: '30m',
    priority: 'Medium',
    notes: 'Review PR #487 for authentication refactor',
    completed: false,
  },
]

// ==================== HELPERS ====================

function generateId(): string {
  return Math.random().toString(36).substring(2, 11) + Date.now().toString(36)
}

function getRelativeTime(deadline: string): string {
  if (!deadline) return ''
  try {
    const now = new Date()
    const target = new Date(deadline)
    const diffMs = target.getTime() - now.getTime()
    const diffHours = Math.round(diffMs / (1000 * 60 * 60))
    const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24))

    if (diffMs < 0) {
      const absDays = Math.abs(diffDays)
      const absHours = Math.abs(diffHours)
      if (absDays >= 1) return `${absDays}d overdue`
      if (absHours >= 1) return `${absHours}h overdue`
      return 'Overdue'
    }
    if (diffDays >= 1) return `in ${diffDays}d`
    if (diffHours >= 1) return `in ${diffHours}h`
    return 'Due soon'
  } catch {
    return ''
  }
}

function formatDeadline(deadline: string): string {
  if (!deadline) return ''
  try {
    const d = new Date(deadline)
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  } catch {
    return deadline
  }
}

function getPriorityColor(priority: string): string {
  switch (priority?.toLowerCase()) {
    case 'high':
      return 'bg-amber-100 text-amber-800 border-amber-300'
    case 'medium':
      return 'bg-orange-50 text-orange-700 border-orange-200'
    case 'low':
      return 'bg-stone-100 text-stone-600 border-stone-200'
    default:
      return 'bg-muted text-muted-foreground border-border'
  }
}

function getPriorityBorderColor(priority: string): string {
  switch (priority?.toLowerCase()) {
    case 'high':
      return 'border-l-amber-500'
    case 'medium':
      return 'border-l-orange-400'
    case 'low':
      return 'border-l-stone-300'
    default:
      return 'border-l-border'
  }
}

function getTimelineDotColor(priority: string): string {
  switch (priority?.toLowerCase()) {
    case 'high':
      return 'bg-amber-500'
    case 'medium':
      return 'bg-orange-400'
    case 'low':
      return 'bg-stone-400'
    default:
      return 'bg-muted-foreground'
  }
}

function parseAgentResponse(result: any): ScheduleResult {
  const empty: ScheduleResult = { schedule: [], warnings: [], summary: '' }

  if (!result || !result.success) return empty

  try {
    let data = result?.response?.result

    // Case 1: data is already the right object with schedule array
    if (data && typeof data === 'object' && !Array.isArray(data) && Array.isArray(data.schedule)) {
      return {
        schedule: data.schedule,
        warnings: Array.isArray(data.warnings) ? data.warnings : [],
        summary: data.summary || '',
      }
    }

    // Case 2: data is a JSON string
    if (typeof data === 'string') {
      try {
        const parsed = JSON.parse(data)
        if (parsed && Array.isArray(parsed.schedule)) {
          return {
            schedule: parsed.schedule,
            warnings: Array.isArray(parsed.warnings) ? parsed.warnings : [],
            summary: parsed.summary || '',
          }
        }
      } catch {}
    }

    // Case 3: data might have a nested text/response field containing JSON
    const textField = data?.text || data?.message || data?.response || data?.content
    if (typeof textField === 'string') {
      try {
        const parsed = JSON.parse(textField)
        if (parsed && Array.isArray(parsed.schedule)) {
          return {
            schedule: parsed.schedule,
            warnings: Array.isArray(parsed.warnings) ? parsed.warnings : [],
            summary: parsed.summary || '',
          }
        }
      } catch {}
    }

    // Case 4: Check raw_response
    if (result?.raw_response) {
      try {
        const parsed = typeof result.raw_response === 'string' ? JSON.parse(result.raw_response) : result.raw_response
        if (parsed && Array.isArray(parsed.schedule)) {
          return {
            schedule: parsed.schedule,
            warnings: Array.isArray(parsed.warnings) ? parsed.warnings : [],
            summary: parsed.summary || '',
          }
        }
      } catch {}
    }

    // Case 5: response itself might have schedule at top level
    const resp = result?.response
    if (resp && typeof resp === 'object' && Array.isArray(resp.schedule)) {
      return {
        schedule: resp.schedule,
        warnings: Array.isArray(resp.warnings) ? resp.warnings : [],
        summary: resp.summary || '',
      }
    }

    return empty
  } catch {
    return empty
  }
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return (
            <h4 key={i} className="font-semibold text-sm mt-3 mb-1">
              {line.slice(4)}
            </h4>
          )
        if (line.startsWith('## '))
          return (
            <h3 key={i} className="font-semibold text-base mt-3 mb-1">
              {line.slice(3)}
            </h3>
          )
        if (line.startsWith('# '))
          return (
            <h2 key={i} className="font-bold text-lg mt-4 mb-2">
              {line.slice(2)}
            </h2>
          )
        if (line.startsWith('- ') || line.startsWith('* '))
          return (
            <li key={i} className="ml-4 list-disc text-sm">
              {formatInline(line.slice(2))}
            </li>
          )
        if (/^\d+\.\s/.test(line))
          return (
            <li key={i} className="ml-4 list-decimal text-sm">
              {formatInline(line.replace(/^\d+\.\s/, ''))}
            </li>
          )
        if (!line.trim()) return <div key={i} className="h-1" />
        return (
          <p key={i} className="text-sm">
            {formatInline(line)}
          </p>
        )
      })}
    </div>
  )
}

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold">
        {part}
      </strong>
    ) : (
      part
    )
  )
}

// ==================== ERROR BOUNDARY ====================

class PageErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: '' })}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm"
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ==================== INLINE COMPONENTS ====================

function TaskCard({
  task,
  onToggle,
  onDelete,
}: {
  task: Task
  onToggle: (id: string) => void
  onDelete: (id: string) => void
}) {
  const relative = getRelativeTime(task.deadline)
  const isOverdue = relative.includes('overdue')

  return (
    <Card className={cn('transition-all duration-200 border-l-4 shadow-sm hover:shadow-md', getPriorityBorderColor(task.priority), task.completed && 'opacity-50')}>
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          <button
            onClick={() => onToggle(task.id)}
            className={cn('mt-0.5 flex-shrink-0 w-5 h-5 rounded-full border-2 flex items-center justify-center transition-colors', task.completed ? 'bg-primary border-primary text-primary-foreground' : 'border-muted-foreground/40 hover:border-primary')}
          >
            {task.completed && <FiCheckCircle className="w-3 h-3" />}
          </button>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <h3 className={cn('font-sans font-medium text-sm truncate', task.completed && 'line-through text-muted-foreground')}>
                {task.title}
              </h3>
            </div>

            <div className="flex items-center gap-2 flex-wrap mt-1.5">
              <Badge variant="outline" className={cn('text-xs px-1.5 py-0 font-normal border', getPriorityColor(task.priority))}>
                {task.priority}
              </Badge>
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <FiClock className="w-3 h-3" />
                {task.duration}
              </span>
              {task.deadline && (
                <span className={cn('flex items-center gap-1 text-xs', isOverdue ? 'text-destructive font-medium' : 'text-muted-foreground')}>
                  <FiCalendar className="w-3 h-3" />
                  {formatDeadline(task.deadline)}
                  {relative && (
                    <span className={cn('ml-0.5', isOverdue ? 'text-destructive' : 'text-muted-foreground/70')}>
                      ({relative})
                    </span>
                  )}
                </span>
              )}
            </div>

            {task.notes && (
              <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed line-clamp-2">
                {task.notes}
              </p>
            )}
          </div>

          <button
            onClick={() => onDelete(task.id)}
            className="flex-shrink-0 p-1.5 rounded-md text-muted-foreground/50 hover:text-destructive hover:bg-destructive/10 transition-colors"
          >
            <FiTrash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </CardContent>
    </Card>
  )
}

function ScheduleTimeline({ scheduleResult }: { scheduleResult: ScheduleResult }) {
  const { schedule, warnings, summary } = scheduleResult

  return (
    <div className="space-y-6">
      {/* Summary */}
      {summary && (
        <Card className="shadow-sm border-primary/20 bg-primary/5">
          <CardContent className="p-4">
            <div className="flex items-start gap-2">
              <FiZap className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />
              <div className="text-sm text-foreground leading-relaxed">
                {renderMarkdown(summary)}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Warnings */}
      {Array.isArray(warnings) && warnings.length > 0 && (
        <Card className="shadow-sm border-amber-300/50 bg-amber-50/50">
          <CardContent className="p-4 space-y-2">
            {warnings.map((warning, idx) => (
              <div key={idx} className="flex items-start gap-2">
                <FiAlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 flex-shrink-0" />
                <p className="text-sm text-amber-800">{warning ?? ''}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Schedule Days */}
      {Array.isArray(schedule) &&
        schedule.map((day, dayIdx) => (
          <div key={dayIdx} className="space-y-3">
            <div className="flex items-center gap-2">
              <FiCalendar className="w-4 h-4 text-primary" />
              <h3 className="font-serif font-semibold text-base tracking-wide text-foreground">
                {day?.day ?? ''}
              </h3>
              {day?.date && (
                <span className="text-xs text-muted-foreground font-sans">{day.date}</span>
              )}
            </div>
            <Separator className="bg-border/30" />

            {/* Time Blocks */}
            <div className="relative pl-6">
              {/* Timeline line */}
              <div className="absolute left-[9px] top-2 bottom-2 w-px bg-border/40" />

              <div className="space-y-3">
                {Array.isArray(day?.time_blocks) &&
                  day.time_blocks.map((block, blockIdx) => (
                    <div key={blockIdx} className="relative flex items-start gap-3">
                      {/* Timeline dot */}
                      <div className={cn('absolute -left-6 top-3 w-[10px] h-[10px] rounded-full border-2 border-card z-10', getTimelineDotColor(block?.priority))} />

                      <Card className={cn('flex-1 shadow-sm border-l-4 hover:shadow-md transition-shadow', getPriorityBorderColor(block?.priority))}>
                        <CardContent className="p-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex-1 min-w-0">
                              <h4 className="font-sans font-medium text-sm text-foreground">
                                {block?.task_title ?? 'Untitled Task'}
                              </h4>
                              <div className="flex items-center gap-2 mt-1 flex-wrap">
                                <span className="text-xs text-muted-foreground flex items-center gap-1">
                                  <FiClock className="w-3 h-3" />
                                  {block?.start_time ?? ''} - {block?.end_time ?? ''}
                                </span>
                                {block?.duration && (
                                  <Badge variant="outline" className="text-xs px-1.5 py-0 border-muted-foreground/20 text-muted-foreground font-normal">
                                    {block.duration}
                                  </Badge>
                                )}
                                {block?.priority && (
                                  <Badge variant="outline" className={cn('text-xs px-1.5 py-0 font-normal border', getPriorityColor(block.priority))}>
                                    {block.priority}
                                  </Badge>
                                )}
                              </div>
                              {block?.notes && (
                                <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
                                  {block.notes}
                                </p>
                              )}
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        ))}
    </div>
  )
}

function ScheduleLoadingSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 mb-2">
        <FiZap className="w-5 h-5 text-primary animate-pulse" />
        <span className="font-serif text-base text-primary font-medium animate-pulse">
          Assembling your schedule...
        </span>
      </div>
      {[1, 2].map((group) => (
        <div key={group} className="space-y-3">
          <Skeleton className="h-5 w-40 bg-muted" />
          <Separator className="bg-border/30" />
          {[1, 2, 3].map((item) => (
            <div key={item} className="pl-6">
              <Skeleton className="h-20 w-full rounded-lg bg-muted" />
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

// ==================== MAIN PAGE ====================

export default function Page() {
  // Navigation state
  const [activeView, setActiveView] = useState<'dashboard' | 'completed'>('dashboard')

  // Task state
  const [tasks, setTasks] = useState<Task[]>([])
  const [showAddDialog, setShowAddDialog] = useState(false)
  const [newTask, setNewTask] = useState<Omit<Task, 'id' | 'completed' | 'completedAt'>>({
    title: '',
    deadline: '',
    duration: '1h',
    priority: 'Medium',
    notes: '',
  })

  // Schedule state
  const [scheduleResult, setScheduleResult] = useState<ScheduleResult | null>(null)
  const [isGenerating, setIsGenerating] = useState(false)
  const [hasGenerated, setHasGenerated] = useState(false)
  const [agentError, setAgentError] = useState<string | null>(null)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)

  // Sample data toggle
  const [sampleDataOn, setSampleDataOn] = useState(false)

  // Derived data
  const activeTasks = useMemo(() => tasks.filter((t) => !t.completed), [tasks])
  const completedTasks = useMemo(() => tasks.filter((t) => t.completed), [tasks])

  // Toggle sample data
  const handleSampleToggle = useCallback((checked: boolean) => {
    setSampleDataOn(checked)
    if (checked) {
      setTasks(SAMPLE_TASKS.map((t) => ({ ...t, id: generateId() })))
      setScheduleResult(null)
      setHasGenerated(false)
      setAgentError(null)
    } else {
      setTasks([])
      setScheduleResult(null)
      setHasGenerated(false)
      setAgentError(null)
    }
  }, [])

  // Task operations
  const handleAddTask = useCallback(() => {
    if (!newTask.title.trim()) return
    const task: Task = {
      id: generateId(),
      title: newTask.title.trim(),
      deadline: newTask.deadline,
      duration: newTask.duration,
      priority: newTask.priority,
      notes: newTask.notes.trim(),
      completed: false,
    }
    setTasks((prev) => [...prev, task])
    setNewTask({ title: '', deadline: '', duration: '1h', priority: 'Medium', notes: '' })
    setShowAddDialog(false)
  }, [newTask])

  const handleDeleteTask = useCallback((id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const handleToggleTask = useCallback((id: string) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === id
          ? {
              ...t,
              completed: !t.completed,
              completedAt: !t.completed ? new Date().toISOString() : undefined,
            }
          : t
      )
    )
  }, [])

  const handleClearCompleted = useCallback(() => {
    setTasks((prev) => prev.filter((t) => !t.completed))
  }, [])

  // Generate schedule
  const handleGenerateSchedule = useCallback(async () => {
    if (activeTasks.length === 0) return

    setIsGenerating(true)
    setAgentError(null)
    setActiveAgentId(AGENT_ID)

    try {
      const taskData = activeTasks.map((t) => ({
        title: t.title,
        deadline: t.deadline,
        estimated_duration: t.duration,
        priority: t.priority,
        notes: t.notes,
      }))

      const message = `Here are my current tasks to schedule:\n\n${JSON.stringify(taskData, null, 2)}\n\nPlease analyze these tasks and generate an optimized schedule with time blocks, ordering by priority and deadlines.`

      const result = await callAIAgent(message, AGENT_ID)
      const parsed = parseAgentResponse(result)

      if (Array.isArray(parsed.schedule) && parsed.schedule.length > 0) {
        setScheduleResult(parsed)
        setHasGenerated(true)
      } else {
        setAgentError('The agent returned an unexpected response format. Please try again.')
      }
    } catch (err: any) {
      setAgentError(err?.message || 'Failed to generate schedule. Please try again.')
    } finally {
      setIsGenerating(false)
      setActiveAgentId(null)
    }
  }, [activeTasks])

  return (
    <PageErrorBoundary>
      <div className="min-h-screen bg-background text-foreground flex">
        {/* ============ SIDEBAR ============ */}
        <aside className="w-56 flex-shrink-0 bg-card border-r border-border/30 flex flex-col">
          <div className="p-5 pb-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center">
                <FiZap className="w-4 h-4 text-primary-foreground" />
              </div>
              <div>
                <h1 className="font-serif font-bold text-lg tracking-wide text-foreground leading-tight">
                  TaskFlow
                </h1>
                <span className="text-[10px] text-muted-foreground font-sans tracking-widest uppercase">
                  AI Scheduler
                </span>
              </div>
            </div>
          </div>

          <Separator className="bg-border/20 mx-4" />

          <nav className="flex-1 px-3 py-4 space-y-1">
            <button
              onClick={() => setActiveView('dashboard')}
              className={cn('w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-sans transition-colors', activeView === 'dashboard' ? 'bg-primary/10 text-primary font-medium' : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground')}
            >
              <FiLayout className="w-4 h-4" />
              Dashboard
            </button>
            <button
              onClick={() => setActiveView('completed')}
              className={cn('w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-sans transition-colors', activeView === 'completed' ? 'bg-primary/10 text-primary font-medium' : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground')}
            >
              <FiCheckSquare className="w-4 h-4" />
              Completed
              {completedTasks.length > 0 && (
                <Badge variant="secondary" className="ml-auto text-xs px-1.5 py-0 h-5 min-w-[20px] flex items-center justify-center">
                  {completedTasks.length}
                </Badge>
              )}
            </button>
          </nav>

          {/* Agent Status */}
          <div className="p-4 mt-auto">
            <Separator className="bg-border/20 mb-3" />
            <div className="space-y-2">
              <p className="text-[10px] font-sans uppercase tracking-widest text-muted-foreground">
                AI Engine
              </p>
              <div className="flex items-center gap-2">
                <div className={cn('w-2 h-2 rounded-full flex-shrink-0', activeAgentId ? 'bg-amber-500 animate-pulse' : 'bg-green-500')} />
                <span className="text-xs text-muted-foreground font-sans truncate">
                  Schedule Assembler
                </span>
              </div>
              <p className="text-[10px] text-muted-foreground/60 font-sans">
                {activeAgentId ? 'Processing...' : 'Ready'}
              </p>
            </div>
          </div>
        </aside>

        {/* ============ MAIN CONTENT ============ */}
        <main className="flex-1 flex flex-col min-h-screen overflow-hidden">
          {/* Header */}
          <header className="flex-shrink-0 px-6 py-4 border-b border-border/20 bg-card/50">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {activeView === 'completed' && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setActiveView('dashboard')}
                    className="text-muted-foreground hover:text-foreground -ml-2"
                  >
                    <FiArrowLeft className="w-4 h-4 mr-1" />
                    Back
                  </Button>
                )}
                <h2 className="font-serif text-xl font-semibold tracking-wide text-foreground">
                  {activeView === 'dashboard' ? 'Dashboard' : 'Completed Tasks'}
                </h2>
                {activeView === 'dashboard' && activeTasks.length > 0 && (
                  <Badge variant="outline" className="border-primary/30 text-primary text-xs font-sans">
                    {activeTasks.length} {activeTasks.length === 1 ? 'task' : 'tasks'}
                  </Badge>
                )}
              </div>

              <div className="flex items-center gap-4">
                {/* Sample Data Toggle */}
                <div className="flex items-center gap-2">
                  <Label htmlFor="sample-toggle" className="text-xs text-muted-foreground font-sans cursor-pointer">
                    Sample Data
                  </Label>
                  <Switch id="sample-toggle" checked={sampleDataOn} onCheckedChange={handleSampleToggle} />
                </div>

                {activeView === 'dashboard' && (
                  <Button
                    onClick={handleGenerateSchedule}
                    disabled={isGenerating || activeTasks.length === 0}
                    className="bg-primary text-primary-foreground hover:bg-primary/90 font-sans text-sm shadow-sm"
                  >
                    {isGenerating ? (
                      <>
                        <FiRefreshCw className="w-4 h-4 mr-2 animate-spin" />
                        Generating...
                      </>
                    ) : (
                      <>
                        <FiZap className="w-4 h-4 mr-2" />
                        {hasGenerated ? 'Regenerate Schedule' : 'Generate Schedule'}
                      </>
                    )}
                  </Button>
                )}
              </div>
            </div>
          </header>

          {/* Content Area */}
          {activeView === 'dashboard' ? (
            <div className="flex-1 flex overflow-hidden">
              {/* ============ TASK LIST PANEL (Left ~40%) ============ */}
              <div className="w-[40%] flex-shrink-0 border-r border-border/20 flex flex-col">
                <div className="px-5 py-3 flex items-center justify-between border-b border-border/10">
                  <h3 className="font-sans text-sm font-medium text-foreground flex items-center gap-2">
                    <FiList className="w-3.5 h-3.5 text-muted-foreground" />
                    Tasks
                  </h3>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowAddDialog(true)}
                    className="text-primary hover:text-primary/80 hover:bg-primary/5 h-7 text-xs"
                  >
                    <FiPlus className="w-3.5 h-3.5 mr-1" />
                    Add Task
                  </Button>
                </div>

                <ScrollArea className="flex-1">
                  <div className="p-4 space-y-3">
                    {tasks.length === 0 ? (
                      <div className="text-center py-16 px-6">
                        <div className="w-12 h-12 rounded-full bg-muted/60 flex items-center justify-center mx-auto mb-4">
                          <FiPlus className="w-5 h-5 text-muted-foreground" />
                        </div>
                        <p className="font-serif text-base text-foreground mb-1">
                          Start by adding your first task
                        </p>
                        <p className="text-xs text-muted-foreground leading-relaxed max-w-[200px] mx-auto">
                          Click the Add Task button above to create tasks with deadlines and priorities.
                        </p>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setShowAddDialog(true)}
                          className="mt-4 text-xs border-primary/30 text-primary hover:bg-primary/5"
                        >
                          <FiPlus className="w-3.5 h-3.5 mr-1" />
                          Add Task
                        </Button>
                      </div>
                    ) : (
                      <>
                        {/* Active tasks first */}
                        {activeTasks.map((task) => (
                          <TaskCard key={task.id} task={task} onToggle={handleToggleTask} onDelete={handleDeleteTask} />
                        ))}
                        {/* Completed tasks at bottom (in dashboard view) */}
                        {completedTasks.length > 0 && activeTasks.length > 0 && (
                          <>
                            <Separator className="bg-border/20 my-2" />
                            <p className="text-xs text-muted-foreground px-1">
                              Completed ({completedTasks.length})
                            </p>
                          </>
                        )}
                        {activeView === 'dashboard' &&
                          completedTasks.map((task) => (
                            <TaskCard key={task.id} task={task} onToggle={handleToggleTask} onDelete={handleDeleteTask} />
                          ))}
                      </>
                    )}
                  </div>
                </ScrollArea>

                {/* Floating Add Button */}
                {tasks.length > 0 && (
                  <div className="p-3 border-t border-border/10 bg-card/30">
                    <Button
                      onClick={() => setShowAddDialog(true)}
                      className="w-full bg-primary/10 text-primary hover:bg-primary/20 border border-primary/20 shadow-none font-sans text-sm"
                      variant="outline"
                    >
                      <FiPlus className="w-4 h-4 mr-2" />
                      Add New Task
                    </Button>
                  </div>
                )}
              </div>

              {/* ============ SCHEDULE VIEW PANEL (Right ~60%) ============ */}
              <div className="flex-1 flex flex-col overflow-hidden">
                <div className="px-5 py-3 border-b border-border/10">
                  <h3 className="font-sans text-sm font-medium text-foreground flex items-center gap-2">
                    <FiCalendar className="w-3.5 h-3.5 text-muted-foreground" />
                    Schedule
                  </h3>
                </div>

                <ScrollArea className="flex-1">
                  <div className="p-5">
                    {isGenerating ? (
                      <ScheduleLoadingSkeleton />
                    ) : agentError ? (
                      <Card className="shadow-sm border-destructive/30">
                        <CardContent className="p-6 text-center">
                          <FiAlertTriangle className="w-8 h-8 text-destructive mx-auto mb-3" />
                          <p className="font-sans text-sm text-destructive mb-3">{agentError}</p>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={handleGenerateSchedule}
                            disabled={activeTasks.length === 0}
                            className="text-xs border-destructive/30 text-destructive hover:bg-destructive/5"
                          >
                            <FiRefreshCw className="w-3.5 h-3.5 mr-1" />
                            Retry
                          </Button>
                        </CardContent>
                      </Card>
                    ) : scheduleResult && Array.isArray(scheduleResult?.schedule) && scheduleResult.schedule.length > 0 ? (
                      <ScheduleTimeline scheduleResult={scheduleResult} />
                    ) : (
                      <div className="text-center py-20 px-6">
                        <div className="w-14 h-14 rounded-full bg-muted/40 flex items-center justify-center mx-auto mb-4">
                          <FiCalendar className="w-6 h-6 text-muted-foreground/60" />
                        </div>
                        <p className="font-serif text-base text-foreground mb-1">
                          {activeTasks.length > 0 ? 'Ready to optimize your schedule' : 'No tasks to schedule yet'}
                        </p>
                        <p className="text-xs text-muted-foreground leading-relaxed max-w-[260px] mx-auto">
                          {activeTasks.length > 0
                            ? 'Click "Generate Schedule" to let AI create an optimized time-blocked plan from your tasks.'
                            : 'Add tasks and click Generate Schedule to get your optimized plan.'}
                        </p>
                        {activeTasks.length > 0 && (
                          <Button onClick={handleGenerateSchedule} size="sm" className="mt-4 bg-primary text-primary-foreground hover:bg-primary/90 text-xs">
                            <FiZap className="w-3.5 h-3.5 mr-1" />
                            Generate Schedule
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </ScrollArea>
              </div>
            </div>
          ) : (
            /* ============ COMPLETED TASKS VIEW ============ */
            <ScrollArea className="flex-1">
              <div className="p-6 max-w-2xl mx-auto">
                {completedTasks.length === 0 ? (
                  <div className="text-center py-20">
                    <div className="w-14 h-14 rounded-full bg-muted/40 flex items-center justify-center mx-auto mb-4">
                      <FiCheckSquare className="w-6 h-6 text-muted-foreground/60" />
                    </div>
                    <p className="font-serif text-base text-foreground mb-1">No completed tasks yet</p>
                    <p className="text-xs text-muted-foreground leading-relaxed max-w-[240px] mx-auto">
                      Mark tasks as complete in the Dashboard to see them here.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between mb-4">
                      <p className="text-sm text-muted-foreground font-sans">
                        {completedTasks.length} completed {completedTasks.length === 1 ? 'task' : 'tasks'}
                      </p>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={handleClearCompleted}
                        className="text-xs text-destructive hover:text-destructive hover:bg-destructive/5"
                      >
                        <FiTrash2 className="w-3 h-3 mr-1" />
                        Clear All
                      </Button>
                    </div>

                    <div className="space-y-3">
                      {completedTasks.map((task) => (
                        <Card key={task.id} className="shadow-sm opacity-70 border-border/20">
                          <CardContent className="p-4">
                            <div className="flex items-start gap-3">
                              <div className="mt-0.5 w-5 h-5 rounded-full bg-primary flex items-center justify-center flex-shrink-0">
                                <FiCheckCircle className="w-3 h-3 text-primary-foreground" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <h3 className="font-sans text-sm line-through text-muted-foreground">{task.title}</h3>
                                <div className="flex items-center gap-2 mt-1">
                                  <Badge variant="outline" className={cn('text-xs px-1.5 py-0 font-normal border opacity-60', getPriorityColor(task.priority))}>
                                    {task.priority}
                                  </Badge>
                                  <span className="flex items-center gap-1 text-xs text-muted-foreground/50">
                                    <FiClock className="w-3 h-3" />
                                    {task.duration}
                                  </span>
                                  {task.completedAt && (
                                    <span className="text-xs text-muted-foreground/50">
                                      Completed {formatDeadline(task.completedAt)}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <button
                                onClick={() => handleToggleTask(task.id)}
                                className="text-xs text-primary hover:underline font-sans flex-shrink-0"
                              >
                                Undo
                              </button>
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </ScrollArea>
          )}
        </main>

        {/* ============ ADD TASK DIALOG ============ */}
        <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
          <DialogContent className="sm:max-w-md bg-card border-border/30">
            <DialogHeader>
              <DialogTitle className="font-serif tracking-wide">Add New Task</DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground font-sans">
                Define your task details and let AI optimize your schedule.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              {/* Title */}
              <div className="space-y-1.5">
                <Label htmlFor="task-title" className="text-xs font-sans font-medium">
                  Task Title <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="task-title"
                  placeholder="e.g., Write project proposal"
                  value={newTask.title}
                  onChange={(e) => setNewTask((prev) => ({ ...prev, title: e.target.value }))}
                  className="font-sans text-sm"
                />
              </div>

              {/* Deadline */}
              <div className="space-y-1.5">
                <Label htmlFor="task-deadline" className="text-xs font-sans font-medium">
                  Deadline
                </Label>
                <Input
                  id="task-deadline"
                  type="datetime-local"
                  value={newTask.deadline}
                  onChange={(e) => setNewTask((prev) => ({ ...prev, deadline: e.target.value }))}
                  className="font-sans text-sm"
                />
              </div>

              {/* Duration */}
              <div className="space-y-1.5">
                <Label htmlFor="task-duration" className="text-xs font-sans font-medium">
                  Estimated Duration
                </Label>
                <Select value={newTask.duration} onValueChange={(val) => setNewTask((prev) => ({ ...prev, duration: val }))}>
                  <SelectTrigger id="task-duration" className="font-sans text-sm">
                    <SelectValue placeholder="Select duration" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="15m">15 minutes</SelectItem>
                    <SelectItem value="30m">30 minutes</SelectItem>
                    <SelectItem value="1h">1 hour</SelectItem>
                    <SelectItem value="2h">2 hours</SelectItem>
                    <SelectItem value="4h">4 hours</SelectItem>
                    <SelectItem value="8h">Full day (8h)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Priority */}
              <div className="space-y-1.5">
                <Label className="text-xs font-sans font-medium">Priority</Label>
                <div className="flex gap-2">
                  {(['Low', 'Medium', 'High'] as const).map((p) => (
                    <button
                      key={p}
                      onClick={() => setNewTask((prev) => ({ ...prev, priority: p }))}
                      className={cn(
                        'flex-1 py-2 rounded-lg text-xs font-sans font-medium transition-all border',
                        newTask.priority === p
                          ? p === 'High'
                            ? 'bg-amber-100 border-amber-400 text-amber-800 shadow-sm'
                            : p === 'Medium'
                            ? 'bg-orange-50 border-orange-300 text-orange-700 shadow-sm'
                            : 'bg-stone-100 border-stone-300 text-stone-700 shadow-sm'
                          : 'bg-muted/30 border-border/30 text-muted-foreground hover:bg-muted/50'
                      )}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              {/* Notes */}
              <div className="space-y-1.5">
                <Label htmlFor="task-notes" className="text-xs font-sans font-medium">
                  Notes <span className="text-muted-foreground">(optional)</span>
                </Label>
                <Textarea
                  id="task-notes"
                  placeholder="Additional details..."
                  value={newTask.notes}
                  onChange={(e) => setNewTask((prev) => ({ ...prev, notes: e.target.value }))}
                  rows={3}
                  className="font-sans text-sm resize-none"
                />
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button
                variant="ghost"
                onClick={() => {
                  setShowAddDialog(false)
                  setNewTask({ title: '', deadline: '', duration: '1h', priority: 'Medium', notes: '' })
                }}
                className="text-sm font-sans"
              >
                Cancel
              </Button>
              <Button
                onClick={handleAddTask}
                disabled={!newTask.title.trim()}
                className="bg-primary text-primary-foreground hover:bg-primary/90 text-sm font-sans"
              >
                Save Task
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </PageErrorBoundary>
  )
}
