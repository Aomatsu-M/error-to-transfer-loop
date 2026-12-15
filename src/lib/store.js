/**
 * append-only なイベントログ（C5 永続化）。
 * 「上書きしない・消さない」ことで初答の不可逆性（ETL-FR-005）を構造的に担保する。
 * UI は localStorage を直接触らず、必ずこのモジュール経由で読み書きする。
 */

const KEY = 'etl.eventlog.v1'
const CLOCK_KEY = 'etl.simclock.v1'

function readRaw() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeRaw(events) {
  try {
    localStorage.setItem(KEY, JSON.stringify(events))
  } catch {
    /* 容量超過・プライベートモード等。UI は落とさない */
  }
}

/** 保存済みイベントを時系列で返す */
export function loadEvents() {
  return readRaw()
}

/**
 * イベントを1件追記する。既存要素は決して書き換えない。
 * @returns {object[]} 追記後の全イベント
 */
export function appendEvent(type, payload) {
  const events = readRaw()
  const next = events.concat({
    seq: events.length + 1,
    type,
    at: new Date().toISOString(),
    payload,
  })
  writeRaw(next)
  return next
}

/** 開発用: ログを破棄して初期状態に戻す */
export function resetEvents() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* noop */
  }
  return []
}

/* ------------------------------------------------------------------ */
/* 日付シミュレーション（教材データ等/README.md §2.1）                 */
/* ------------------------------------------------------------------ */

/** 実日付に加算する日数オフセット。3・14・28日課題の期限到来を手元で確認するための開発用スイッチ */
export function loadDayOffset() {
  try {
    return Number(localStorage.getItem(CLOCK_KEY) || 0) || 0
  } catch {
    return 0
  }
}

export function saveDayOffset(days) {
  try {
    localStorage.setItem(CLOCK_KEY, String(days))
  } catch {
    /* noop */
  }
  return days
}
