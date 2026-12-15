/**
 * 学級集計（C7 / ETL-FR-020, 030〜032 / §12 匿名化）。
 * 入力は「同梱モック39人＋操作中の本人1人」。サーバ移行時もこの純関数はそのまま使える。
 */

import { HINT_LEVELS } from './session.js'

/** 学級投影で5名未満のカテゴリは「その他」にまとめる（§12） */
export const MIN_CELL = 5

/**
 * 反復エラー候補（ETL-FR-020 / ETL-AC-005）。
 * 同一カテゴリが「異なる課題」で2回以上現れた生徒を返す。同じ課題内の重複は数えない。
 */
export function repeatCandidates(submissions) {
  const byStudent = new Map()
  for (const s of submissions) {
    const cat = s.resolved_category || s.self_category
    if (!cat) continue
    if (!byStudent.has(s.student_id)) byStudent.set(s.student_id, new Map())
    const m = byStudent.get(s.student_id)
    if (!m.has(cat)) m.set(cat, new Set())
    m.get(cat).add(s.assignment_id)
  }
  const out = []
  for (const [studentId, m] of byStudent) {
    for (const [cat, assignments] of m) {
      if (assignments.size >= 2) {
        out.push({
          student_id: studentId,
          error_category: cat,
          occurrences: assignments.size,
          assignment_ids: [...assignments].sort(),
        })
      }
    }
  }
  return out.sort((a, b) => b.occurrences - a.occurrences || a.student_id.localeCompare(b.student_id))
}

/** カテゴリ別の人数分布。バー幅は最大値で正規化する側（UI）に渡す */
export function categoryDistribution(submissions, categories) {
  const counts = new Map()
  for (const s of submissions) {
    const cat = s.resolved_category || s.self_category
    if (!cat) continue
    if (!counts.has(cat)) counts.set(cat, new Set())
    counts.get(cat).add(s.student_id)
  }
  return categories
    .map((c) => ({ id: c.id, label: c.label, count: counts.get(c.id)?.size || 0 }))
    .sort((a, b) => b.count - a.count)
}

/** 5名未満のセルを「その他」に畳む（§12 / C7） */
export function anonymize(rows) {
  const kept = rows.filter((r) => r.count >= MIN_CELL)
  const small = rows.filter((r) => r.count > 0 && r.count < MIN_CELL)
  if (!small.length) return { rows: kept, suppressedCategories: 0, suppressedCount: 0 }
  const total = small.reduce((a, r) => a + r.count, 0)
  return {
    rows: kept.concat({ id: '__other__', label: `その他（${small.length}分類）`, count: total, suppressed: true }),
    suppressedCategories: small.length,
    suppressedCount: total,
  }
}

/** 生徒ごとの到達ヒント段階（未開封は H0） */
export function hintDepthByStudent(hintEvents) {
  const depth = new Map()
  for (const h of hintEvents) {
    const key = h.focus_submission_id
    const cur = depth.get(key) || 'H0'
    if (HINT_LEVELS.indexOf(h.level) > HINT_LEVELS.indexOf(cur)) depth.set(key, h.level)
  }
  return depth
}

/** ヒント段階の分布。H0（自力）を含めて必ず合計が母数と一致する */
export function hintLevelDistribution(submissions, hintEvents) {
  const depth = hintDepthByStudent(hintEvents)
  const buckets = ['H0', ...HINT_LEVELS]
  const counts = Object.fromEntries(buckets.map((b) => [b, 0]))
  for (const s of submissions) counts[depth.get(s.id) || 'H0'] += 1
  return buckets.map((b) => ({ id: b, label: b === 'H0' ? 'H0 自力' : b, count: counts[b] }))
}

/**
 * 直後修正率と遅延支援なし転移率を「別系列」で返す（ETL-FR-032）。
 * 一つの割合に混ぜない。
 */
export function transferSummary(submissions, results) {
  const revised = submissions.filter((s) => s.revision?.paper_completed).length
  const immediate = {
    numerator: revised,
    denominator: submissions.length,
    rate: submissions.length ? revised / submissions.length : 0,
  }

  const finished = results.filter((r) =>
    ['unsupported_success', 'supported_success', 'relapse', 'hold'].includes(r.outcome),
  )
  const unsupported = finished.filter((r) => r.outcome === 'unsupported_success').length
  const delayed = {
    numerator: unsupported,
    denominator: finished.length,
    rate: finished.length ? unsupported / finished.length : 0,
  }
  return { immediate, delayed }
}

/** 転移結果の内訳。合計が必ず100%になるよう pending / carried_over も含めて返す */
export function outcomeBreakdown(results) {
  const order = ['unsupported_success', 'supported_success', 'relapse', 'hold', 'carried_over', 'pending']
  const counts = Object.fromEntries(order.map((o) => [o, 0]))
  for (const r of results) if (counts[r.outcome] !== undefined) counts[r.outcome] += 1
  const total = results.length || 1
  return order.map((o) => ({ id: o, count: counts[o], pct: (counts[o] / total) * 100 }))
}

/** 間隔（3/14/28日）ごとの支援なし成功率 */
export function byInterval(results) {
  return [3, 14, 28].map((days) => {
    const rows = results.filter((r) => r.interval_days === days)
    const finished = rows.filter((r) =>
      ['unsupported_success', 'supported_success', 'relapse', 'hold'].includes(r.outcome),
    )
    const ok = finished.filter((r) => r.outcome === 'unsupported_success').length
    return {
      id: `day${days}`,
      label: `${days}日後`,
      count: ok,
      denominator: finished.length,
      rate: finished.length ? ok / finished.length : 0,
    }
  })
}

/**
 * 教師確認キュー（ETL-FR-030 / ETL-FR-031 / ETL-AC-009）。
 * 反復・AI低信頼・自己分類との不一致・高支援依存を優先し、最大10件に切る。
 */
export function buildReviewQueue(submissions, hintEvents, repeats, limit = 10) {
  const depth = hintDepthByStudent(hintEvents)
  const repeatSet = new Set(repeats.map((r) => `${r.student_id}:${r.error_category}`))

  const rows = submissions.map((s) => {
    const cat = s.resolved_category || s.self_category
    const reasons = []
    let score = 0
    if (repeatSet.has(`${s.student_id}:${cat}`)) {
      reasons.push('反復エラー')
      score += 50
    }
    if (s.detection_source === 'ai_candidate' && (s.ai_confidence ?? 1) < 0.8) {
      reasons.push(`AI低信頼 ${(s.ai_confidence ?? 0).toFixed(2)}`)
      score += 40
    }
    if (s.self_category && cat && s.self_category !== cat) {
      reasons.push('自己分類と候補が不一致')
      score += 25
    }
    const d = depth.get(s.id) || 'H0'
    if (d === 'H3' || d === 'H4') {
      reasons.push(`高支援依存 ${d}`)
      score += 20
    }
    if (!s.teacher_verified) score += 5
    return { ...s, key: s.id, reached_hint: d, reasons, score }
  })

  return rows
    .filter((r) => r.reasons.length > 0)
    .sort((a, b) => b.score - a.score || a.student_id.localeCompare(b.student_id))
    .slice(0, limit)
}

/* ------------------------------------------------------------------ */
/* CSV 書き出し（端末故障時の紙票運用・§11）                            */
/* ------------------------------------------------------------------ */

export function toCsv(rows, columns) {
  const esc = (v) => {
    const s = v === null || v === undefined ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const head = columns.map((c) => esc(c.label)).join(',')
  const body = rows.map((r) => columns.map((c) => esc(c.get(r))).join(',')).join('\n')
  return `${head}\n${body}\n`
}

export function downloadCsv(filename, csv) {
  const blob = new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export function pct(x) {
  return `${Math.round(x * 100)}%`
}
