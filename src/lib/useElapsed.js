import { useEffect, useState } from 'react'

/**
 * タイマー（C11）。1秒ごとにカウンタを進めるのではなく、
 * 毎 tick で「開始時刻からの実経過」を Date.now() から算出する。
 * タブが背面に回って描画が止まっても、復帰時に正しい値になる。
 *
 * @param {number|null} startedAtMs 開始時刻（epoch ms）。null ならタイマー停止
 * @param {number} intervalMs 再描画間隔
 * @returns {number} 経過秒（整数）
 */
export function useElapsedSeconds(startedAtMs, intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!startedAtMs) return undefined
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(id)
  }, [startedAtMs, intervalMs])

  if (!startedAtMs) return 0
  return Math.max(0, Math.floor((now - startedAtMs) / 1000))
}

/** 秒 → mm:ss */
export function formatClock(seconds) {
  const s = Math.max(0, Math.floor(seconds))
  const m = Math.floor(s / 60)
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

/** 残り時間（負にならない） */
export function remaining(totalSeconds, elapsedSeconds) {
  return Math.max(0, totalSeconds - elapsedSeconds)
}
