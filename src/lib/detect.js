/**
 * 決定論的な誤り検出（ETL-FR-011 / ETL-AC-002）。
 *
 * `@data/detection_rules.json` の正規表現を、生徒が入力した `focus_text` に対して
 * 実際に実行する。入力を参照しない固定ヒントは返さない。
 * 返すのは「位置（span）とカテゴリ候補」だけで、修正文は決して生成しない（ETL-FR-012）。
 */

import rulesData from '@data/detection_rules.json'

/** 正規表現は毎回作り直さずキャッシュする。壊れた規則はスキップする（UI を落とさない） */
const COMPILED = rulesData
  .map((rule) => {
    try {
      return { rule, re: new RegExp(rule.pattern, `${rule.flags || ''}g`) }
    } catch {
      return null
    }
  })
  .filter(Boolean)

export const MIN_FOCUS_LENGTH = 1
export const MAX_FOCUS_LENGTH = 200
export const MAX_REASON_LENGTH = 60

/** focus_text の検証（§8.2） */
export function validateFocusText(text) {
  const t = (text || '').trim()
  if (t.length < MIN_FOCUS_LENGTH) return { ok: false, reason: '対象箇所を入力してください' }
  if (t.length > MAX_FOCUS_LENGTH)
    return { ok: false, reason: `対象箇所は${MAX_FOCUS_LENGTH}字以内です（現在 ${t.length}字）` }
  return { ok: true, reason: '' }
}

/**
 * span が原文の範囲内かを検証する（§8.2「範囲外AI出力は破棄」）。
 * 決定論的ルールの結果にも同じ検証を通し、破棄されたものは監査ログへ回す。
 */
export function isSpanInRange(text, start, end) {
  return (
    Number.isInteger(start) &&
    Number.isInteger(end) &&
    start >= 0 &&
    end <= text.length &&
    start < end
  )
}

/**
 * 決定論的ルールを実行する。
 * @param {string} text 生徒が登録した対象箇所（1〜200字）
 * @param {Set<string>|null} activeCategoryIds 有効版に存在するカテゴリID（ETL-FR-010）
 * @returns {{candidates: object[], discarded: object[]}}
 */
export function runDetection(text, activeCategoryIds = null) {
  const src = text || ''
  const candidates = []
  const discarded = []

  for (const { rule, re } of COMPILED) {
    if (activeCategoryIds && !activeCategoryIds.has(rule.category_id)) continue
    re.lastIndex = 0
    let m = re.exec(src)
    let guard = 0
    while (m && guard < 20) {
      guard += 1
      const start = m.index
      const end = m.index + (m[0]?.length || 0)
      const hit = {
        key: `${rule.id}@${start}`,
        source: 'rule',
        rule_id: rule.id,
        error_category_id: rule.category_id,
        span_start: start,
        span_end: end,
        matched_text: src.slice(start, end),
        message_ja: rule.message_ja,
        example_wrong: rule.example_wrong,
        example_right: rule.example_right,
        confidence: 1,
      }
      if (isSpanInRange(src, start, end)) candidates.push(hit)
      else discarded.push({ ...hit, discard_reason: 'span_out_of_range' })
      if (re.lastIndex === m.index) re.lastIndex += 1
      m = re.exec(src)
    }
  }

  // 同じ位置・同じカテゴリの重複を畳む。位置の早い順に並べる
  const seen = new Set()
  const unique = []
  for (const c of candidates.sort((a, b) => a.span_start - b.span_start)) {
    const k = `${c.error_category_id}:${c.span_start}:${c.span_end}`
    if (seen.has(k)) continue
    seen.add(k)
    unique.push(c)
  }

  return { candidates: unique, discarded }
}

/**
 * 限定AI候補の受理判定（ETL-AC-008 / §7）。
 * 信頼度0.80未満、範囲不明、指定外キーを含む出力は自動確定させない。
 */
export const AI_CONFIDENCE_FLOOR = 0.8
const ALLOWED_AI_KEYS = [
  'span_start',
  'span_end',
  'error_category_id',
  'confidence',
  'short_rationale',
  'abstain',
]

export function validateAiCandidate(candidate, text, activeCategoryIds) {
  if (!candidate || candidate.abstain) return { accepted: false, reason: 'AIが判定を棄却しました' }
  const extra = Object.keys(candidate).filter((k) => !ALLOWED_AI_KEYS.includes(k))
  if (extra.length)
    return {
      accepted: false,
      reason: `指定外のキー（${extra.join(', ')}）を含むため生徒画面には表示せず監査ログへ送ります`,
    }
  if (!isSpanInRange(text, candidate.span_start, candidate.span_end))
    return { accepted: false, reason: '対象範囲が原文の外を指しているため破棄しました' }
  if (activeCategoryIds && !activeCategoryIds.has(candidate.error_category_id))
    return { accepted: false, reason: '有効版に存在しないカテゴリIDのため破棄しました' }
  if (!(candidate.confidence >= AI_CONFIDENCE_FLOOR))
    return {
      accepted: false,
      reason: `信頼度 ${candidate.confidence} は基準 ${AI_CONFIDENCE_FLOOR} 未満のため判定保留にします`,
    }
  return { accepted: true, reason: '' }
}

/** 対象箇所のうち span を強調表示するための分割 */
export function splitSpan(text, start, end) {
  if (!isSpanInRange(text, start, end)) return [text, '', '']
  return [text.slice(0, start), text.slice(start, end), text.slice(end)]
}
