/**
 * 遅延転移キュー（C8 / ETL-FR-021〜025）。
 * 3・14・28日後の期限を作り、欠席・未実施は失敗にせず次授業日へ繰り越す。
 * 28日課題が終わるまでは「習得済み」と表示しない（ETL-FR-024）。
 */

import templatesData from '@data/transfer_templates.json'

export const RESULT_CHOICES = [
  {
    id: 'unsupported_success',
    label: '支援なしで成功',
    outcome: 'unsupported_success',
    support_level: 'none',
    tone: 'ok',
  },
  {
    id: 'supported_success',
    label: '支援ありで成功',
    outcome: 'supported_success',
    support_level: 'hinted',
    tone: 'warn',
  },
  {
    id: 'relapse',
    label: '再発（同じ誤り）',
    outcome: 'relapse',
    support_level: 'none',
    tone: 'bad',
  },
  { id: 'hold', label: '判定保留', outcome: 'hold', support_level: 'none', tone: 'muted' },
]

export const OUTCOME_LABEL = {
  unsupported_success: '支援なしで成功',
  supported_success: '支援ありで成功',
  relapse: '再発',
  hold: '判定保留',
  pending: '未実施',
  carried_over: '繰り越し',
}

export const DIMENSION_LABEL = {
  topic: '話題',
  audience: '読み手',
  skill: '技能',
}

export function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00+09:00`)
  d.setDate(d.getDate() + days)
  return toDateString(d)
}

export function toDateString(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** 開発用スイッチ込みの「今日」。固定日付の埋め込みはしない（C11） */
export function simulatedToday(dayOffset = 0) {
  const d = new Date()
  d.setDate(d.getDate() + dayOffset)
  return toDateString(d)
}

export function formatJa(isoDate) {
  if (!isoDate) return '—'
  const [, m, d] = isoDate.split('-')
  return `${Number(m)}月${Number(d)}日`
}

export function templatesFor(categoryId) {
  return templatesData.filter((t) => t.error_category_id === categoryId)
}

/**
 * 本人の転移キューを生成する（ETL-FR-021/022）。
 * 承認済みテンプレートから、話題・読み手・技能を最低1要素変えたものを間隔ごとに選ぶ。
 *
 * @param {object} assignment 現在の課題
 * @param {string} categoryId 確定したエラーカテゴリ
 * @param {string} baseDate 起点日（YYYY-MM-DD）
 * @param {number[]|null} overrideDays 個別に上書きした間隔（ETL-FR-022）
 */
export function buildTransferQueue(assignment, categoryId, baseDate, overrideDays = null) {
  const days = overrideDays || assignment.reintroduce_days || [3, 14, 28]
  const pool = templatesFor(categoryId)
  return days.map((d, i) => {
    const tpl = pool.find((t) => t.interval_days === d) || pool[i % Math.max(1, pool.length)] || null
    return {
      context_key: `${assignment.id}:${categoryId}:day${d}`,
      source_assignment_id: assignment.id,
      error_category: categoryId,
      transfer_template_id: tpl?.id || null,
      template: tpl,
      interval_days: d,
      due_date: addDays(baseDate, d),
      support_allowed: false,
      outcome: 'pending',
      support_level: 'none',
      student_reason: '',
    }
  })
}

/**
 * 期限を過ぎた未実施を carried_over にして次の授業日へ送る（ETL-FR-025 / ETL-AC-007）。
 * 失敗としては数えない。
 */
export function applyCarryOver(queue, today, nextClassDate) {
  return queue.map((q) => {
    if (q.outcome !== 'pending') return q
    if (q.due_date >= today) return q
    return {
      ...q,
      outcome: 'carried_over',
      due_date: nextClassDate || addDays(q.due_date, 7),
      carried_over_from: q.due_date,
    }
  })
}

/** 記録済みイベントをキューへ重ねる */
export function mergeResults(queue, transferState) {
  return queue.map((q) => {
    const rec = transferState[q.context_key]
    if (!rec) return q
    return {
      ...q,
      outcome: rec.outcome,
      support_level: rec.support_level,
      student_reason: rec.student_reason || '',
      completed_at: rec.completed_at,
    }
  })
}

/**
 * 28日課題が終わるまでは「習得済み」と断定しない（ETL-FR-024 / ETL-AC-006）。
 */
export function masteryLabel(queue) {
  const day28 = queue.find((q) => q.interval_days === 28)
  const done = (q) => q && !['pending', 'carried_over', 'hold'].includes(q.outcome)
  if (!done(day28)) {
    return {
      label: '追跡中',
      tone: 'muted',
      note: '28日課題が終わるまで「習得済み」とは表示しません',
    }
  }
  const allUnsupported = queue.every((q) => q.outcome === 'unsupported_success')
  if (allUnsupported) {
    return {
      label: '支援なしで再使用できた',
      tone: 'ok',
      note: '3・14・28日すべてで支援なし成功',
    }
  }
  if (day28.outcome === 'unsupported_success' || day28.outcome === 'supported_success') {
    return {
      label: '再使用できた（支援あり）',
      tone: 'warn',
      note: '28日課題は成功。途中で支援を使っています',
    }
  }
  return { label: '再発あり', tone: 'bad', note: '28日課題で同じ誤りが再発しました' }
}
