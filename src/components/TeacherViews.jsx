import { useMemo, useState } from 'react'
import { CheckCircle2, Download, LockOpen, TriangleAlert } from 'lucide-react'

import { PHASES, phaseIndex } from '../lib/session.js'
import {
  anonymize,
  byInterval,
  categoryDistribution,
  downloadCsv,
  hintLevelDistribution,
  outcomeBreakdown,
  pct,
  toCsv,
} from '../lib/aggregate.js'
import { OUTCOME_LABEL, formatJa } from '../lib/transfer.js'
import { BarChart, EmptyState, Head, Metric, StackedBar, StatusTag } from './Ui.jsx'

const OUTCOME_TONE = {
  unsupported_success: 'ok',
  supported_success: 'warn',
  relapse: 'bad',
  hold: 'muted',
  carried_over: 'muted',
  pending: 'muted',
}

/* ------------------------------------------------------------------ */
/* 概要（ETL-FR-032：直後修正率と遅延支援なし転移率を別系列で出す）      */
/* ------------------------------------------------------------------ */

export function TeacherHome({ categories, submissions, hintEvents, results, repeats, summary, studentCount }) {
  const dist = useMemo(() => categoryDistribution(submissions, categories), [submissions, categories])
  const anon = useMemo(() => anonymize(dist), [dist])
  const hintDist = useMemo(
    () => hintLevelDistribution(submissions, hintEvents),
    [submissions, hintEvents],
  )
  const breakdown = useMemo(() => outcomeBreakdown(results), [results])
  const intervals = useMemo(() => byInterval(results), [results])

  const repeatByCategory = useMemo(() => {
    const m = new Map()
    for (const r of repeats) m.set(r.error_category, (m.get(r.error_category) || 0) + 1)
    return categories
      .map((c) => ({ id: c.id, label: c.label, count: m.get(c.id) || 0 }))
      .filter((r) => r.count > 0)
      .sort((a, b) => b.count - a.count)
  }, [repeats, categories])

  return (
    <>
      <Head
        eyebrow="CLASS OVERVIEW"
        title="直せたかと、後日使えたかを分けて見る。"
        text={`同梱モック39人＋操作中の本人1人＝${studentCount}人分の実データを集計しています。`}
      />

      <div className="grid">
        <Metric
          n={`${summary.immediate.numerator} / ${summary.immediate.denominator}`}
          l="直後修正率"
          d={pct(summary.immediate.rate)}
          hint="ヒントを受けた直後に紙で修正を完了した割合"
        />
        <Metric
          n={`${summary.delayed.numerator} / ${summary.delayed.denominator}`}
          l="遅延・支援なし転移率"
          d={pct(summary.delayed.rate)}
          hint="3・14・28日後に支援なしで成功した割合。直後修正とは別系列"
        />
        <Metric
          n={repeats.length}
          l="反復候補（件）"
          hint="同じカテゴリが別の課題で2回以上出た生徒×カテゴリの件数"
        />
        <Metric
          n={submissions.length}
          l="登録済み着目箇所"
          hint="全文添削ではなく、生徒が選んだ一箇所だけ"
        />

        <div className="card span6">
          <div className="card-head">
            <h2>エラーカテゴリの分布</h2>
            <span className="pill">5名未満は「その他」に統合</span>
          </div>
          {anon.rows.length === 0 ? (
            <EmptyState>集計できる提出がまだありません。</EmptyState>
          ) : (
            <BarChart rows={anon.rows} caption="エラーカテゴリ別の該当人数" />
          )}
          <p className="muted metric-hint">
            {anon.suppressedCategories > 0
              ? `${anon.suppressedCategories}分類・のべ${anon.suppressedCount}人を「その他」にまとめました（§12）。`
              : '秘匿対象のカテゴリはありません。'}
          </p>
        </div>

        <div className="card span6">
          <div className="card-head">
            <h2>到達ヒント段階</h2>
            <span className="pill">H0 起点</span>
          </div>
          <BarChart rows={hintDist} caption="到達したヒント段階ごとの提出数" unit="件" />
          <p className="muted metric-hint">
            H0 は一つもヒントを開かずに修正した提出です。初期状態は必ず H0 から始まります。
          </p>
        </div>

        <div className="card span6">
          <div className="card-head">
            <h2>転移結果の内訳</h2>
            <span className="pill">合計 {results.length} 件</span>
          </div>
          <StackedBar
            caption="転移結果の内訳"
            segments={breakdown.map((b) => ({
              id: b.id,
              label: OUTCOME_LABEL[b.id],
              count: b.count,
              pct: b.pct,
              tone: OUTCOME_TONE[b.id],
            }))}
          />
        </div>

        <div className="card span6">
          <div className="card-head">
            <h2>間隔ごとの支援なし成功</h2>
          </div>
          <div className="table-scroll">
            <table className="table">
              <caption className="visually-hidden">間隔ごとの支援なし成功率</caption>
              <thead>
                <tr>
                  <th scope="col">間隔</th>
                  <th scope="col">支援なし成功</th>
                  <th scope="col">実施済み</th>
                  <th scope="col">割合</th>
                </tr>
              </thead>
              <tbody>
                {intervals.map((r) => (
                  <tr key={r.id}>
                    <th scope="row">{r.label}</th>
                    <td>{r.count}</td>
                    <td>{r.denominator}</td>
                    <td>{r.denominator ? pct(r.rate) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card span12">
          <div className="card-head">
            <h2>反復エラーの多いカテゴリ</h2>
            <span className="pill">ETL-FR-020</span>
          </div>
          {repeatByCategory.length === 0 ? (
            <EmptyState>別の課題で2回以上現れたカテゴリはまだありません。</EmptyState>
          ) : (
            <BarChart rows={repeatByCategory} caption="反復候補となった生徒数（カテゴリ別）" />
          )}
        </div>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* 授業を進行（ETL-FR-002：紙フェーズの解除は教員の一括操作）           */
/* ------------------------------------------------------------------ */

export function TeacherLive({ assignment, state, onSetPhase, say }) {
  const [confirming, setConfirming] = useState(null)
  const current = phaseIndex(state.phase)

  return (
    <>
      <Head
        eyebrow="LIVE"
        title="紙の解除は、教員が一括で行う。"
        text="生徒側に解除ボタンはありません。クラス全員の入力欄はここでまとめて開きます。"
      />

      <div className="grid">
        <div className="card span12">
          <div className="card-head">
            <h2>{assignment.title_ja}</h2>
            <span className="pill">
              現在: {PHASES[current].label}
            </span>
          </div>
          <div className="flow">
            {PHASES.map((p, i) => (
              <div
                key={p.id}
                className={`flow-step ${i < current ? 'done' : ''} ${i === current ? 'now' : ''}`}
              >
                <span className="flow-no">{i + 1}</span>
                {p.label}
                {i === current && <span className="flow-now-mark">進行中</span>}
              </div>
            ))}
          </div>
          <p className="muted metric-hint">{PHASES[current].note}</p>

          <div className="confirm-actions" style={{ marginTop: 18, flexWrap: 'wrap' }}>
            {PHASES.map((p, i) => (
              <button
                key={p.id}
                type="button"
                className={i === current ? 'secondary' : 'ghost'}
                disabled={i === current}
                onClick={() => setConfirming(p.id)}
              >
                {i === 1 && <LockOpen size={14} aria-hidden="true" />}
                {p.label}へ
              </button>
            ))}
          </div>

          {confirming && (
            <div className="confirm-box">
              <p>
                クラス全員を「{PHASES.find((p) => p.id === confirming).label}」に切り替えます。
                {confirming === 'input' &&
                  '生徒の入力欄はこの操作で初めて表示されます。紙の作業が終わっているか確認してください。'}
              </p>
              <div className="confirm-actions">
                <button
                  type="button"
                  className="primary"
                  onClick={() => {
                    onSetPhase(confirming)
                    say(`全員を「${PHASES.find((p) => p.id === confirming).label}」に切り替えました`)
                    setConfirming(null)
                  }}
                >
                  一括で切り替える
                </button>
                <button type="button" className="ghost" onClick={() => setConfirming(null)}>
                  やめる
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="card span12">
          <div className="card-head">
            <h2>課題設定（ETL-FR-001）</h2>
            <span className="pill">version {assignment.version}</span>
          </div>
          <div className="table-scroll">
            <table className="table">
              <caption className="visually-hidden">課題の設定内容</caption>
              <tbody>
                <tr>
                  <th scope="row">目的</th>
                  <td>{assignment.purpose}</td>
                </tr>
                <tr>
                  <th scope="row">読み手</th>
                  <td>{assignment.audience}</td>
                </tr>
                <tr>
                  <th scope="row">語数／秒数</th>
                  <td>
                    {assignment.length_limit.min}〜{assignment.length_limit.max}{' '}
                    {assignment.length_limit.unit === 'words' ? '語' : '秒'}
                  </td>
                </tr>
                <tr>
                  <th scope="row">対象形式</th>
                  <td>{assignment.target_forms.join(' / ')}</td>
                </tr>
                <tr>
                  <th scope="row">紙作業時間</th>
                  <td>{assignment.paper_minutes} 分</td>
                </tr>
                <tr>
                  <th scope="row">転移間隔</th>
                  <td>{assignment.reintroduce_days.join(' / ')} 日後</td>
                </tr>
                <tr>
                  <th scope="row">正解文の表示</th>
                  <td>{assignment.allow_answer_display ? '許可（自己修正提出後）' : '不可'}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* 教材バンク（エラー分類とヒント階層・転移テンプレートの版管理）        */
/* ------------------------------------------------------------------ */

export function TeacherLibrary({ categories, templates, rulesCount }) {
  const [catId, setCatId] = useState('')
  const cat = categories.find((c) => c.id === catId) || null
  const tpls = templates.filter((t) => !catId || t.error_category_id === catId)

  return (
    <>
      <Head
        eyebrow="LIBRARY"
        title="分類・ヒント・転移課題を確認する。"
        text={`エラー分類 ${categories.length}種 / 検出規則 ${rulesCount}件 / 転移テンプレート ${templates.length}件。`}
      />

      <div className="filter-row">
        <div className="field">
          <label htmlFor="lib-cat">エラーカテゴリで絞り込む</label>
          <select id="lib-cat" value={catId} onChange={(e) => setCatId(e.target.value)}>
            <option value="">すべて</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid">
        {cat && (
          <div className="card span12">
            <div className="card-head">
              <h2>{cat.label}</h2>
              <span className="pill">有効版 {cat.active_version}</span>
            </div>
            <p className="muted">{cat.definition}</p>
            <div className="table-scroll">
              <table className="table compare">
                <caption className="visually-hidden">{cat.label}の例と反例</caption>
                <thead>
                  <tr>
                    <th scope="col">誤りの例</th>
                    <th scope="col">正しい例（反例）</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="cell-en">{cat.positive_examples.join(' / ')}</td>
                    <td className="cell-en">{cat.counterexamples.join(' / ')}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <h3 style={{ fontSize: 14, marginTop: 18 }}>ヒント階層（H1→H4）</h3>
            <ul className="answer-list">
              {cat.hints.map((h) => (
                <li key={h.level}>
                  <span className="answer-no">{h.level}</span>
                  <span>
                    <b>{h.label_ja}</b>
                    <span className="row-sub">{h.body_ja}</span>
                  </span>
                  <span className="muted">{h.content_id}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="card span12">
          <div className="card-head">
            <h2>転移テンプレート</h2>
            <span className="pill">{tpls.length} 件</span>
          </div>
          <div className="table-scroll">
            <table className="table">
              <caption className="visually-hidden">承認済み転移テンプレート</caption>
              <thead>
                <tr>
                  <th scope="col">ID</th>
                  <th scope="col">カテゴリ</th>
                  <th scope="col">間隔</th>
                  <th scope="col">変える要素</th>
                  <th scope="col">課題文</th>
                </tr>
              </thead>
              <tbody>
                {tpls.slice(0, 42).map((t) => (
                  <tr key={t.id}>
                    <th scope="row">{t.id}</th>
                    <td>{categories.find((c) => c.id === t.error_category_id)?.label}</td>
                    <td>{t.interval_days}日</td>
                    <td>{t.changed_dimensions.join('・')}</td>
                    <td>{t.prompt_ja}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* 確認キュー（ETL-FR-030/031 最大10件）                                */
/* ------------------------------------------------------------------ */

export function TeacherReview({ queue, categories, students, state, onConfirm, say }) {
  const label = (id) => categories.find((c) => c.id === id)?.label || id
  const code = (id) => students.find((s) => s.id === id)?.display_code || id

  return (
    <>
      <Head
        eyebrow="REVIEW QUEUE"
        title="全員分ではなく、優先10件だけ。"
        text="反復エラー・AI低信頼・自己分類との不一致・高支援依存を上位に並べています。"
        actions={
          <button
            type="button"
            className="ghost"
            onClick={() => {
              downloadCsv(
                'etl_review_queue.csv',
                toCsv(queue, [
                  { label: '生徒コード', get: (r) => code(r.student_id) },
                  { label: '課題', get: (r) => r.assignment_id },
                  { label: '対象箇所', get: (r) => r.focus_text },
                  { label: '自己分類', get: (r) => label(r.self_category) },
                  { label: '候補カテゴリ', get: (r) => label(r.resolved_category) },
                  { label: '到達ヒント', get: (r) => r.reached_hint },
                  { label: '優先理由', get: (r) => r.reasons.join(' / ') },
                ]),
              )
              say('確認キューを CSV に書き出しました')
            }}
          >
            <Download size={15} aria-hidden="true" /> CSV
          </button>
        }
      />

      {queue.length === 0 ? (
        <EmptyState>優先して確認すべき案件はありません。</EmptyState>
      ) : (
        <div className="grid">
          {queue.map((r) => {
            const done = state.reviewed.has(r.key)
            return (
              <div className="card span6" key={r.key}>
                <div className="card-head">
                  <h2>{code(r.student_id)}</h2>
                  {done ? (
                    <StatusTag tone="ok">
                      <CheckCircle2 size={12} aria-hidden="true" /> 確認済み
                    </StatusTag>
                  ) : (
                    <StatusTag tone="bad">
                      <TriangleAlert size={12} aria-hidden="true" /> 要確認
                    </StatusTag>
                  )}
                </div>
                <p className="prompt-en" style={{ fontSize: 18 }}>
                  {r.focus_text}
                </p>
                <ul className="answer-list">
                  <li>
                    <span className="answer-no">自</span>
                    <span>自己分類</span>
                    <span>{label(r.self_category)}</span>
                  </li>
                  <li>
                    <span className="answer-no">候</span>
                    <span>候補カテゴリ（{r.detection_source === 'rule' ? '規則' : '限定AI'}）</span>
                    <span>
                      {label(r.resolved_category)}
                      {r.ai_confidence != null && ` / 信頼度 ${r.ai_confidence.toFixed(2)}`}
                    </span>
                  </li>
                  <li>
                    <span className="answer-no">支</span>
                    <span>到達ヒント</span>
                    <span>{r.reached_hint}</span>
                  </li>
                </ul>
                <div className="reply-row">
                  {r.reasons.map((x) => (
                    <span className="chip on" key={x}>
                      {x}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  className="secondary full"
                  disabled={done}
                  onClick={() => {
                    onConfirm(r.key)
                    say(`${code(r.student_id)} を確認済みにしました`)
                  }}
                >
                  {done ? '確認済み' : '確認して定型コメントを返す'}
                </button>
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}

/* ------------------------------------------------------------------ */
/* 転移結果（概要へフォールスルーせず、この画面を必ず描画する）          */
/* ------------------------------------------------------------------ */

export function TeacherTransfer({ results, categories, students, today }) {
  const [intervalFilter, setIntervalFilter] = useState('')
  const [outcome, setOutcome] = useState('')

  const rows = results.filter(
    (r) =>
      (intervalFilter === '' || String(r.interval_days) === intervalFilter) &&
      (outcome === '' || r.outcome === outcome),
  )
  const label = (id) => categories.find((c) => c.id === id)?.label || id
  const code = (id) => students.find((s) => s.id === id)?.display_code || id

  return (
    <>
      <Head
        eyebrow="TRANSFER RESULTS"
        title="遅延転移の結果一覧。"
        text={`本日 ${formatJa(today)} 時点。欠席・未実施は失敗ではなく「繰り越し」として扱います。`}
      />

      <div className="filter-row">
        <div className="field">
          <label htmlFor="tr-interval">間隔</label>
          <select
            id="tr-interval"
            value={intervalFilter}
            onChange={(e) => setIntervalFilter(e.target.value)}
          >
            <option value="">すべて</option>
            <option value="3">3日後</option>
            <option value="14">14日後</option>
            <option value="28">28日後</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="tr-outcome">結果</label>
          <select id="tr-outcome" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
            <option value="">すべて</option>
            {Object.entries(OUTCOME_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="card span12">
        <div className="card-head">
          <h2>結果 {rows.length} 件</h2>
          <span className="pill">全 {results.length} 件</span>
        </div>
        {rows.length === 0 ? (
          <EmptyState>条件に合う結果がありません。</EmptyState>
        ) : (
          <div className="table-scroll">
            <table className="table">
              <caption className="visually-hidden">遅延転移の結果一覧</caption>
              <thead>
                <tr>
                  <th scope="col">生徒</th>
                  <th scope="col">カテゴリ</th>
                  <th scope="col">間隔</th>
                  <th scope="col">期限</th>
                  <th scope="col">結果</th>
                  <th scope="col">支援</th>
                  <th scope="col">教師確認</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 120).map((r) => (
                  <tr key={r.id}>
                    <th scope="row">{code(r.student_id)}</th>
                    <td>{label(r.error_category)}</td>
                    <td>{r.interval_days}日</td>
                    <td>{formatJa(r.due_date)}</td>
                    <td>
                      <StatusTag tone={OUTCOME_TONE[r.outcome]}>{OUTCOME_LABEL[r.outcome]}</StatusTag>
                    </td>
                    <td>{r.support_level === 'hinted' ? 'あり' : 'なし'}</td>
                    <td>{r.teacher_verified ? '済' : '未'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rows.length > 120 && (
          <p className="muted metric-hint">先頭120件を表示しています。CSVで全件出力できます。</p>
        )}
      </div>
    </>
  )
}
