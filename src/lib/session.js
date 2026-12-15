/**
 * イベントログ → 画面状態への投影（projection）。
 * イベントは append-only なので、状態は常にログを畳み込んで作る。
 * これにより「初答は上書きできない」（ETL-FR-005）が構造的に保証され、
 * ロールを切り替えても生徒 state が失われない（＝ロール切替で初期化されるバグの修正）。
 */

/** 操作中の生徒。同梱モック39人＋本人1人＝40人になるよう、この生徒のモック行は持たない */
export const SELF_ID = 'stu-2b-040'

/** 授業フェーズ。紙 → 構造化入力 → 段階支援 → 紙で自己修正 → 遅延転移 */
export const PHASES = [
  { id: 'paper', label: '紙で初期産出', note: '端末に入力欄も生成支援も出さない（ETL-FR-002）' },
  { id: 'input', label: '構造化入力', note: '全文転記ではなく着目箇所だけを登録する' },
  { id: 'feedback', label: '自己診断と段階支援', note: '生徒が要求した分だけヒントを開く' },
  { id: 'revise', label: '紙で自己修正', note: '端末を伏せ、別の色で直す' },
  { id: 'transfer', label: '遅延転移', note: '3・14・28日後に話題や読み手を変えて再産出' },
]

export const PHASE_ORDER = PHASES.map((p) => p.id)

export function phaseIndex(id) {
  const i = PHASE_ORDER.indexOf(id)
  return i === -1 ? 0 : i
}

export function phaseLabel(id) {
  return PHASES.find((p) => p.id === id)?.label || id
}

export const EVENT = {
  PHASE_SET: 'assignment.phase_set',
  FOCUS_SUBMITTED: 'focus.submitted',
  FOCUS_REVISION: 'focus.revision',
  CANDIDATE_REPLY: 'candidate.student_confirmation',
  HINT_OPENED: 'hint.opened',
  REVISION_SAVED: 'revision.saved',
  TRANSFER_RESULT: 'transfer.result',
  REVIEW_CONFIRMED: 'review.confirmed',
  PAPER_TIMER_STARTED: 'paper.timer_started',
  REVISE_TIMER_STARTED: 'revise.timer_started',
}

/**
 * @param {object[]} events append-only ログ
 * @param {object} assignment assignments.json の1件（現在の課題）
 */
export function project(events, assignment) {
  const state = {
    selfId: SELF_ID,
    /** 教員が一括で切り替えるフェーズ（ETL-FR-002 / 画面要件2） */
    phase: 'paper',
    phaseChangedAt: null,
    /** 初答。先勝ちで上書き不可 */
    focus: null,
    /** 訂正。version を上げた別レコードとして append される */
    focusRevisions: [],
    /** 候補への生徒回答。candidate_key → 'agree' | 'disagree' | 'unknown' */
    candidateReply: {},
    /** 開封したヒント。level → { level, content_id, requested_at } */
    hints: {},
    /** 紙修正の記録（ETL-FR-017） */
    revision: null,
    /** 遅延転移の結果。context_key → 記録 */
    transfer: {},
    /** 教師が確認済みにしたキュー行 */
    reviewed: new Set(),
    paperStartedAt: null,
    reviseStartedAt: null,
  }

  for (const e of events) {
    const p = e.payload || {}
    if (p.assignment_id && assignment && p.assignment_id !== assignment.id) continue
    switch (e.type) {
      case EVENT.PHASE_SET:
        state.phase = p.phase
        state.phaseChangedAt = Date.parse(e.at)
        break
      case EVENT.FOCUS_SUBMITTED:
        // 先勝ち。二度目以降は無視する＝初答は上書きできない（ETL-FR-005）
        if (!state.focus) state.focus = { ...p, locked_at: e.at }
        break
      case EVENT.FOCUS_REVISION:
        state.focusRevisions.push({ ...p, locked_at: e.at })
        break
      case EVENT.CANDIDATE_REPLY:
        state.candidateReply[p.candidate_key] = p.student_confirmation
        break
      case EVENT.HINT_OPENED:
        if (!state.hints[p.level]) state.hints[p.level] = { ...p, requested_at: e.at }
        break
      case EVENT.REVISION_SAVED:
        state.revision = { ...p, submitted_at: e.at }
        break
      case EVENT.TRANSFER_RESULT:
        state.transfer[p.context_key] = { ...p, completed_at: e.at }
        break
      case EVENT.REVIEW_CONFIRMED:
        state.reviewed.add(p.key)
        break
      case EVENT.PAPER_TIMER_STARTED:
        if (!state.paperStartedAt) state.paperStartedAt = Date.parse(e.at)
        break
      case EVENT.REVISE_TIMER_STARTED:
        if (!state.reviseStartedAt) state.reviseStartedAt = Date.parse(e.at)
        break
      default:
        break
    }
  }

  return state
}

/** 到達したヒントの最終段階。未開封なら H0（ETL-FR-014 の起点） */
export const HINT_LEVELS = ['H1', 'H2', 'H3', 'H4']

export function reachedHintLevel(state) {
  for (let i = HINT_LEVELS.length - 1; i >= 0; i -= 1) {
    if (state.hints[HINT_LEVELS[i]]) return HINT_LEVELS[i]
  }
  return 'H0'
}

/** 次に開けるヒント段階。順に1段ずつしか開けない */
export function nextHintLevel(state) {
  const reached = reachedHintLevel(state)
  if (reached === 'H0') return 'H1'
  const i = HINT_LEVELS.indexOf(reached)
  return i < HINT_LEVELS.length - 1 ? HINT_LEVELS[i + 1] : null
}

/**
 * フェーズゲート（C3 / ETL-AC-001）。
 * 「今このビューを開いてよいか」と「開けない理由」を1か所で決める。
 */
export function viewGate(viewId, { role, state }) {
  if (role === 'teacher') return { allowed: true, reason: '' }
  const pi = phaseIndex(state.phase)

  switch (viewId) {
    case 'task':
      return { allowed: true, reason: '' }
    case 'focus':
      if (pi < phaseIndex('input'))
        return { allowed: false, reason: '紙で書き終えたあと、先生が一括で入力を解禁すると開きます' }
      return { allowed: true, reason: '' }
    case 'diagnose':
      if (!state.focus) return { allowed: false, reason: '着目箇所を確定すると開きます' }
      if (pi < phaseIndex('feedback'))
        return { allowed: false, reason: '先生が「自己診断と段階支援」に切り替えると開きます' }
      return { allowed: true, reason: '' }
    case 'revise':
      if (!state.focus) return { allowed: false, reason: '着目箇所を確定すると開きます' }
      if (pi < phaseIndex('revise'))
        return { allowed: false, reason: '先生が「紙で自己修正」に切り替えると開きます' }
      return { allowed: true, reason: '' }
    case 'transfer':
      if (!state.revision)
        return { allowed: false, reason: '紙での修正理由を登録すると開きます' }
      return { allowed: true, reason: '' }
    case 'history':
      return { allowed: true, reason: '' }
    default:
      return { allowed: true, reason: '' }
  }
}
