/** 画面をまたいで使う小さな部品。状態を持たない。 */

export function Head({ eyebrow, title, text, actions }) {
  return (
    <div className="hero">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        {text && <p>{text}</p>}
      </div>
      {actions}
    </div>
  )
}

export function Metric({ n, l, d, hint }) {
  return (
    <div className="card span3 metric">
      <div className="label">{l}</div>
      <div className="value">{n}</div>
      {d && <div className="delta">{d}</div>}
      {hint && <div className="muted metric-hint">{hint}</div>}
    </div>
  )
}

/**
 * 横棒グラフ。バー幅はインデックスではなく実データの最大値で正規化し、
 * 色だけに頼らず必ず数値を併記する（C9 / §11）。
 */
export function BarChart({ rows, caption, unit = '人' }) {
  const max = Math.max(1, ...rows.map((r) => r.count))
  return (
    <div className="bar-chart" role="img" aria-label={caption}>
      {rows.map((r) => (
        <div className="bar-wrap" key={r.id}>
          <span className="bar-value">{r.count}</span>
          <div
            className={`bar ${r.suppressed ? 'alt' : ''}`}
            style={{ height: `${(r.count / max) * 100}%` }}
          />
          <span className="bar-label">{r.label}</span>
        </div>
      ))}
      <table className="visually-hidden">
        <caption>{caption}</caption>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <th scope="row">{r.label}</th>
              <td>
                {r.count}
                {unit}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** 横向きの割合バー。凡例の合計が必ず100%になるよう、残余も1区分として描く */
export function StackedBar({ segments, caption }) {
  const total = segments.reduce((a, s) => a + s.pct, 0) || 1
  return (
    <div>
      <div className="stack" role="img" aria-label={caption}>
        {segments.map((s) => (
          <span
            key={s.id}
            className={`stack-seg tone-${s.tone || 'muted'}`}
            style={{ width: `${(s.pct / total) * 100}%` }}
          />
        ))}
      </div>
      <ul className="legend-list">
        {segments.map((s) => (
          <li key={s.id}>
            <span className={`dot tone-${s.tone || 'muted'}`} aria-hidden="true" />
            {s.label} {s.count}件（{s.pct.toFixed(1)}%）
          </li>
        ))}
      </ul>
      <p className="muted metric-hint">
        合計 {segments.reduce((a, s) => a + s.count, 0)}件 / {total.toFixed(1)}%（未説明の残余を作らない）
      </p>
    </div>
  )
}

export function StatusTag({ tone = 'muted', children }) {
  const cls =
    tone === 'ok' ? 'status ok' : tone === 'bad' ? 'status' : tone === 'warn' ? 'status warn' : 'status neutral'
  return <span className={cls}>{children}</span>
}

export function EmptyState({ children }) {
  return <div className="empty">{children}</div>
}

/** 対象箇所のうち検出位置だけを目立たせる。修正文は決して出さない（ETL-FR-012） */
export function SpanHighlight({ before, hit, after }) {
  return (
    <p className="prompt-en">
      {before}
      <mark>{hit}</mark>
      {after}
    </p>
  )
}
