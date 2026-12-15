import { useCallback, useMemo, useState } from 'react'
import {
  CalendarClock,
  ChartColumn,
  ClipboardCheck,
  History,
  LayoutDashboard,
  Library,
  Lock,
  PenLine,
  Play,
  Repeat2,
  RotateCcw,
  Stethoscope,
} from 'lucide-react'

/* ------------------------------------------------------------------ */
/* データ（C6）。すべて 教材データ等/02 の正本を @data alias で直参照する */
/* ------------------------------------------------------------------ */
import assignmentsData from '@data/assignments.json'
import errorCategoriesData from '@data/error_categories.json'
import detectionRulesData from '@data/detection_rules.json'
import transferTemplatesData from '@data/transfer_templates.json'
import revisionReasonsData from '@data/revision_reason_categories.json'
import studentsData from '@data/students.mock.json'
import focusSubmissionsData from '@data/focus_submissions.mock.json'
import hintEventsData from '@data/hint_events.mock.json'
import transferResultsData from '@data/transfer_results.mock.json'

import {
  appendEvent,
  loadDayOffset,
  loadEvents,
  resetEvents,
  saveDayOffset,
} from './lib/store.js'
import {
  EVENT,
  PHASES,
  SELF_ID,
  phaseLabel,
  project,
  reachedHintLevel,
  viewGate,
} from './lib/session.js'
import {
  buildReviewQueue,
  repeatCandidates,
  transferSummary,
} from './lib/aggregate.js'
import {
  applyCarryOver,
  buildTransferQueue,
  mergeResults,
  simulatedToday,
} from './lib/transfer.js'

import {
  DiagnoseView,
  FocusView,
  HistoryView,
  ReviseView,
  TaskView,
  TransferView,
} from './components/StudentViews.jsx'
import {
  TeacherHome,
  TeacherLibrary,
  TeacherLive,
  TeacherReview,
  TeacherTransfer,
} from './components/TeacherViews.jsx'

/* ------------------------------------------------------------------ */

const ASSIGNMENT = assignmentsData.find((a) => a.status === 'active') || assignmentsData[0]
/** 同梱モックのうち本人の行は持たない。39人＋本人の実データ＝40人（C7） */
const PEER_SUBMISSIONS = focusSubmissionsData.filter((s) => s.student_id !== SELF_ID)
const PEER_HINTS = hintEventsData.filter((h) => h.student_id !== SELF_ID)
const PEER_RESULTS = transferResultsData.filter((r) => r.student_id !== SELF_ID)

const TEACHER_NAV = [
  ['home', '概要', LayoutDashboard],
  ['live', '授業を進行', Play],
  ['library', '教材バンク', Library],
  ['review', '確認キュー', ClipboardCheck],
  ['transfer', '転移結果', CalendarClock],
]

const STUDENT_NAV = [
  ['task', '今日の課題', LayoutDashboard],
  ['focus', '着目箇所を登録', PenLine],
  ['diagnose', '自己診断とヒント', Stethoscope],
  ['revise', '紙で自己修正', Library],
  ['transfer', '転移課題', CalendarClock],
  ['history', '自分の記録', History],
]

export default function App() {
  const [events, setEvents] = useState(loadEvents)
  const [role, setRole] = useState('teacher')
  /** ロールごとに view を分けて保持する。切り替えても生徒の画面位置と state は失われない */
  const [teacherView, setTeacherView] = useState('home')
  const [studentView, setStudentView] = useState('task')
  const [toast, setToast] = useState('')
  const [dayOffset, setDayOffset] = useState(loadDayOffset)

  const state = useMemo(() => project(events, ASSIGNMENT), [events])
  const today = simulatedToday(dayOffset)

  const say = useCallback((text) => {
    setToast(text)
    window.setTimeout(() => setToast(''), 2600)
  }, [])

  const append = useCallback((type, payload) => {
    setEvents(appendEvent(type, payload))
  }, [])

  /* ---------------- 本人の実データをモック39人と合流させる ---------------- */

  const selfSubmission = useMemo(() => {
    if (!state.focus) return null
    const reached = reachedHintLevel(state)
    return {
      id: `fs-self-${ASSIGNMENT.id}`,
      student_id: SELF_ID,
      assignment_id: ASSIGNMENT.id,
      intended_meaning: state.focus.intended_meaning,
      focus_text: state.focus.focus_text,
      self_category: state.focus.self_category,
      confidence: state.focus.confidence,
      version: state.focus.version,
      submitted_at: state.focus.locked_at,
      resolved_category: state.focus.self_category,
      detection_source: 'rule',
      ai_confidence: null,
      teacher_verified: false,
      reached_hint: reached,
      revision: state.revision
        ? {
            student_reason_category: state.revision.student_reason_category,
            free_text: state.revision.free_text,
            paper_completed: true,
            submitted_at: state.revision.submitted_at,
          }
        : { paper_completed: false },
    }
  }, [state])

  const selfHints = useMemo(
    () =>
      Object.values(state.hints).map((h, i) => ({
        id: `he-self-${i}`,
        student_id: SELF_ID,
        focus_submission_id: `fs-self-${ASSIGNMENT.id}`,
        error_category_id: h.error_category_id,
        level: h.level,
        content_id: h.content_id,
        requested_at: h.requested_at,
      })),
    [state.hints],
  )

  /** 本人の転移キュー。紙修正を登録した日を起点に 3/14/28 日後を作る */
  const selfQueue = useMemo(() => {
    if (!state.revision || !state.focus) return []
    const base = new Date(state.revision.submitted_at)
    const baseDate = `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(
      base.getDate(),
    ).padStart(2, '0')}`
    const q = buildTransferQueue(ASSIGNMENT, state.focus.self_category, baseDate)
    return applyCarryOver(mergeResults(q, state.transfer), today, null)
  }, [state.revision, state.focus, state.transfer, today])

  const selfResults = useMemo(
    () =>
      selfQueue
        .filter((q) => q.outcome !== 'pending')
        .map((q) => ({
          id: `tr-self-${q.context_key}`,
          student_id: SELF_ID,
          source_assignment_id: q.source_assignment_id,
          error_category: q.error_category,
          transfer_template_id: q.transfer_template_id,
          interval_days: q.interval_days,
          due_date: q.due_date,
          completed_at: q.completed_at || null,
          outcome: q.outcome,
          support_level: q.support_level,
          teacher_verified: false,
        })),
    [selfQueue],
  )

  const allSubmissions = useMemo(
    () => (selfSubmission ? PEER_SUBMISSIONS.concat(selfSubmission) : PEER_SUBMISSIONS),
    [selfSubmission],
  )
  const allHints = useMemo(() => PEER_HINTS.concat(selfHints), [selfHints])
  const allResults = useMemo(() => PEER_RESULTS.concat(selfResults), [selfResults])

  const repeats = useMemo(() => repeatCandidates(allSubmissions), [allSubmissions])
  const reviewQueue = useMemo(
    () => buildReviewQueue(allSubmissions, allHints, repeats, 10),
    [allSubmissions, allHints, repeats],
  )
  const summary = useMemo(
    () => transferSummary(allSubmissions, allResults),
    [allSubmissions, allResults],
  )

  /* ---------------- ナビゲーションとフェーズゲート ---------------- */

  const view = role === 'teacher' ? teacherView : studentView
  const setView = role === 'teacher' ? setTeacherView : setStudentView
  const nav = role === 'teacher' ? TEACHER_NAV : STUDENT_NAV

  const gateOf = useCallback((id) => viewGate(id, { role, state }), [role, state])
  const currentGate = gateOf(view)

  const goto = (id) => {
    const gate = gateOf(id)
    if (!gate.allowed) {
      say(gate.reason)
      return
    }
    setView(id)
  }

  /* ---------------- 画面本体 ---------------- */

  const studentBody = () => {
    if (!currentGate.allowed) {
      return (
        <div className="card">
          <div className="card-head">
            <h2>まだ開けません</h2>
            <span className="pill">
              <Lock size={12} aria-hidden="true" /> {phaseLabel(state.phase)}
            </span>
          </div>
          <p className="muted">{currentGate.reason}</p>
        </div>
      )
    }
    switch (studentView) {
      case 'focus':
        return (
          <FocusView
            assignment={ASSIGNMENT}
            categories={errorCategoriesData}
            state={state}
            say={say}
            onSubmit={(p) => append(EVENT.FOCUS_SUBMITTED, p)}
            onRevise={(p) => append(EVENT.FOCUS_REVISION, p)}
          />
        )
      case 'diagnose':
        return (
          <DiagnoseView
            assignment={ASSIGNMENT}
            categories={errorCategoriesData}
            state={state}
            say={say}
            onReply={(p) => append(EVENT.CANDIDATE_REPLY, p)}
            onOpenHint={(p) => append(EVENT.HINT_OPENED, p)}
          />
        )
      case 'revise':
        return (
          <ReviseView
            assignment={ASSIGNMENT}
            reasons={revisionReasonsData}
            state={state}
            say={say}
            onStartTimer={() =>
              append(EVENT.REVISE_TIMER_STARTED, { assignment_id: ASSIGNMENT.id })
            }
            onSave={(p) => append(EVENT.REVISION_SAVED, p)}
          />
        )
      case 'transfer':
        return (
          <TransferView
            queue={selfQueue}
            today={today}
            categories={errorCategoriesData}
            say={say}
            onRecord={(p) => append(EVENT.TRANSFER_RESULT, { ...p, assignment_id: ASSIGNMENT.id })}
          />
        )
      case 'history':
        return (
          <HistoryView
            state={state}
            categories={errorCategoriesData}
            reasons={revisionReasonsData}
            queue={selfQueue}
          />
        )
      case 'task':
      default:
        return (
          <TaskView
            assignment={ASSIGNMENT}
            state={state}
            onStartPaper={() =>
              append(EVENT.PAPER_TIMER_STARTED, { assignment_id: ASSIGNMENT.id })
            }
            onGoFocus={() => goto('focus')}
          />
        )
    }
  }

  const teacherBody = () => {
    switch (teacherView) {
      case 'live':
        return (
          <TeacherLive
            assignment={ASSIGNMENT}
            state={state}
            say={say}
            onSetPhase={(phase) =>
              append(EVENT.PHASE_SET, { assignment_id: ASSIGNMENT.id, phase })
            }
          />
        )
      case 'library':
        return (
          <TeacherLibrary
            categories={errorCategoriesData}
            templates={transferTemplatesData}
            rulesCount={detectionRulesData.length}
          />
        )
      case 'review':
        return (
          <TeacherReview
            queue={reviewQueue}
            categories={errorCategoriesData}
            students={studentsData}
            state={state}
            say={say}
            onConfirm={(key) => append(EVENT.REVIEW_CONFIRMED, { key })}
          />
        )
      case 'transfer':
        // 概要へフォールスルーさせない。必ずこの画面を返す
        return (
          <TeacherTransfer
            results={allResults}
            categories={errorCategoriesData}
            students={studentsData}
            today={today}
          />
        )
      case 'home':
      default:
        return (
          <TeacherHome
            categories={errorCategoriesData}
            submissions={allSubmissions}
            hintEvents={allHints}
            results={allResults}
            repeats={repeats}
            summary={summary}
            studentCount={studentsData.length}
          />
        )
    }
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <div className="logo" aria-hidden="true">
            <Repeat2 size={18} />
          </div>
          <span>Error → Transfer</span>
        </div>
        <div className="top-actions">
          <span className="pill phase-pill">現在のフェーズ: {phaseLabel(state.phase)}</span>
          <div className="role" role="group" aria-label="役割の切り替え">
            <button
              type="button"
              className={role === 'teacher' ? 'active' : ''}
              aria-pressed={role === 'teacher'}
              onClick={() => setRole('teacher')}
            >
              教員
            </button>
            <button
              type="button"
              className={role === 'student' ? 'active' : ''}
              aria-pressed={role === 'student'}
              onClick={() => setRole('student')}
            >
              生徒
            </button>
          </div>
        </div>
      </header>

      <div className="shell">
        <aside>
          <p className="nav-label" id="nav-label">
            Repair loop
          </p>
          <nav className="nav" aria-labelledby="nav-label">
            {nav.map(([id, label, Icon]) => {
              const gate = gateOf(id)
              return (
                <button
                  key={id}
                  type="button"
                  className={view === id ? 'active' : ''}
                  aria-current={view === id ? 'page' : undefined}
                  disabled={!gate.allowed}
                  title={gate.allowed ? undefined : gate.reason}
                  onClick={() => goto(id)}
                >
                  <Icon size={16} aria-hidden="true" />
                  {label}
                  {!gate.allowed && <Lock size={13} className="nav-lock" aria-hidden="true" />}
                </button>
              )
            })}
          </nav>

          {role === 'student' && (
            <ul className="gate-notes">
              {STUDENT_NAV.map(([id, label]) => {
                const gate = gateOf(id)
                if (gate.allowed) return null
                return (
                  <li key={id}>
                    <b>{label}</b>
                    <span className="row-sub">{gate.reason}</span>
                  </li>
                )
              })}
            </ul>
          )}

          <div className="side-note">
            <strong>書き直さない。</strong>
            <p>
              返るのは位置と分類の候補だけです。必要な段階のヒントだけを自分で開き、
              紙に戻って自分の手で直します。
            </p>
          </div>

          <div className="side-note">
            <strong>日付シミュレーション</strong>
            <p>3・14・28日後の期限到来を手元で確認するための開発用スイッチです。</p>
            <div className="range-row">
              <label htmlFor="dayoffset" className="visually-hidden">
                日数オフセット
              </label>
              <input
                id="dayoffset"
                type="range"
                min={0}
                max={40}
                step={1}
                value={dayOffset}
                onChange={(e) => setDayOffset(saveDayOffset(Number(e.target.value)))}
              />
              <output htmlFor="dayoffset">+{dayOffset}日</output>
            </div>
            <button
              type="button"
              className="ghost full"
              onClick={() => {
                setEvents(resetEvents())
                setDayOffset(saveDayOffset(0))
                setStudentView('task')
                setTeacherView('home')
                say('記録を初期化しました')
              }}
            >
              <RotateCcw size={14} aria-hidden="true" /> 記録を初期化
            </button>
          </div>
        </aside>

        <main>{role === 'teacher' ? teacherBody() : studentBody()}</main>

        <nav className="bottom-tabs" aria-label="画面の切り替え">
          {nav.map(([id, label, Icon]) => {
            const gate = gateOf(id)
            return (
              <button
                key={id}
                type="button"
                className={view === id ? 'active' : ''}
                aria-current={view === id ? 'page' : undefined}
                disabled={!gate.allowed}
                onClick={() => goto(id)}
              >
                <Icon size={17} aria-hidden="true" />
                {label}
              </button>
            )
          })}
        </nav>

        {toast && (
          <div className="toast" role="status" aria-live="polite">
            {toast}
          </div>
        )}
      </div>

      <p className="visually-hidden">
        授業フェーズは {PHASES.map((p) => p.label).join('、')} の順に進みます。
      </p>
    </div>
  )
}
