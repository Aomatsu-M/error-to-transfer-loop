import { useMemo, useState } from 'react'
import {
  ArrowRight,
  CalendarClock,
  CircleHelp,
  FilePenLine,
  Lock,
  LockOpen,
  Search,
  ShieldCheck,
} from 'lucide-react'

import {
  MAX_FOCUS_LENGTH,
  MAX_REASON_LENGTH,
  runDetection,
  splitSpan,
  validateFocusText,
} from '../lib/detect.js'
import { HINT_LEVELS, nextHintLevel, reachedHintLevel } from '../lib/session.js'
import { formatClock, remaining, useElapsedSeconds } from '../lib/useElapsed.js'
import {
  DIMENSION_LABEL,
  OUTCOME_LABEL,
  RESULT_CHOICES,
  formatJa,
  masteryLabel,
} from '../lib/transfer.js'
import { EmptyState, Head, SpanHighlight, StatusTag } from './Ui.jsx'

/* ------------------------------------------------------------------ */
/* 1. 紙：初期産出（ETL-FR-002 / ETL-AC-001）                          */
/*    紙フェーズ中は入力欄も生成支援も画面に出さない                    */
/* ------------------------------------------------------------------ */

export function TaskView({ assignment, state, onStartPaper, onGoFocus }) {
  const elapsed = useElapsedSeconds(state.paperStartedAt)
  const left = remaining(assignment.paper_minutes * 60, elapsed)
  const paperPhase = state.phase === 'paper'

  return (
    <>
      <Head
        eyebrow={paperPhase ? 'PAPER FIRST' : '構造化入力'}
        title={assignment.title_ja}
        text={assignment.prompt_ja}
      />

      <div className="grid">
        <div className="card span7">
          <div className="card-head">
            <h2>今日の課題</h2>
            <span className="pill">version {assignment.version}</span>
          </div>
          <dl className="deflist">
            <div>
              <dt>目的</dt>
              <dd>{assignment.purpose}</dd>
            </div>
            <div>
              <dt>読み手</dt>
              <dd>{assignment.audience}</dd>
            </div>
            <div>
              <dt>分量</dt>
              <dd>
                {assignment.length_limit.min}〜{assignment.length_limit.max}
                {assignment.length_limit.unit === 'words' ? ' 語' : ' 秒'}
              </dd>
            </div>
            <div>
              <dt>対象形式</dt>
              <dd>{assignment.target_forms.join(' / ')}</dd>
            </div>
            <div>
              <dt>紙の作業時間</dt>
              <dd>{assignment.paper_minutes} 分</dd>
            </div>
          </dl>
        </div>

        <div className="card span5">
          {paperPhase ? (
            <div className="paper-box">
              <div className="paper-icon" aria-hidden="true">
                <FilePenLine />
              </div>
              <h2>検索・翻訳・AIは使いません</h2>
              <p className="muted">
                迷った跡、言い換えの候補、消した跡もそのまま残してください。あとで自分の判断を振り返ります。
              </p>
              {state.paperStartedAt ? (
                <div className="timer">
                  <div className="big-number" aria-live="off">
                    {formatClock(left)}
                  </div>
                  <p className="muted">
                    残り時間（{assignment.paper_minutes}分）。0 になっても自動では締め切りません
                  </p>
                </div>
              ) : (
                <button type="button" className="primary" onClick={onStartPaper}>
                  紙の作業を始める <ArrowRight size={16} />
                </button>
              )}
              <p className="notice" style={{ marginTop: 16, textAlign: 'left' }}>
                <Lock size={14} aria-hidden="true" /> 入力欄は先生が一括で解禁するまで表示されません。
                自分の操作では解禁できません。
              </p>
            </div>
          ) : (
            <div className="paper-box">
              <div className="paper-icon" aria-hidden="true">
                <LockOpen />
              </div>
              <h2>入力が解禁されました</h2>
              <p className="muted">
                作文の全文は入力しません。いちばん自信がない一箇所だけを登録します。
              </p>
              <button type="button" className="primary" onClick={onGoFocus}>
                着目箇所を登録する <ArrowRight size={16} />
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* 2. 構造化入力（ETL-FR-003 / ETL-FR-005）                            */
/* ------------------------------------------------------------------ */

export function FocusView({ assignment, categories, state, onSubmit, onRevise, say }) {
  const locked = Boolean(state.focus)
  const [meaning, setMeaning] = useState('')
  const [text, setText] = useState('')
  const [cat, setCat] = useState('')
  const [confidence, setConfidence] = useState(50)
  const [photo, setPhoto] = useState(false)
  const [reviseText, setReviseText] = useState('')
  const [reviseNote, setReviseNote] = useState('')

  const textCheck = validateFocusText(text)
  const canSubmit = meaning.trim().length > 0 && textCheck.ok && cat !== ''

  const latest = state.focusRevisions.length
    ? state.focusRevisions[state.focusRevisions.length - 1]
    : state.focus

  if (locked) {
    return (
      <>
        <Head
          eyebrow="LOCKED"
          title="初答は確定しました。"
          text="初答は上書きできません。考えが変わった場合は、別の版として追記します（ETL-FR-005）。"
        />
        <div className="grid">
          <div className="card span7">
            <div className="card-head">
              <h2>確定した着目箇所</h2>
              <StatusTag tone="ok">
                <Lock size={12} aria-hidden="true" /> 版 {state.focus.version}
              </StatusTag>
            </div>
            <p className="muted">伝えたい意味</p>
            <p>{state.focus.intended_meaning}</p>
            <p className="muted" style={{ marginTop: 14 }}>
              対象箇所（{state.focus.focus_text.length}字）
            </p>
            <p className="prompt-en">{state.focus.focus_text}</p>
            <ul className="answer-list">
              <li>
                <span className="answer-no">自</span>
                <span>自己分類</span>
                <span>{categories.find((c) => c.id === state.focus.self_category)?.label || '—'}</span>
              </li>
              <li>
                <span className="answer-no">確</span>
                <span>確信度</span>
                <span>{state.focus.confidence} / 100</span>
              </li>
              <li>
                <span className="answer-no">時</span>
                <span>確定時刻</span>
                <span>{new Date(state.focus.locked_at).toLocaleString('ja-JP')}</span>
              </li>
              <li>
                <span className="answer-no">紙</span>
                <span>紙原稿の写真</span>
                <span>{state.focus.paper_image_attached ? '任意提出あり' : '提出なし（任意）'}</span>
              </li>
            </ul>
          </div>

          <div className="card span5">
            <div className="card-head">
              <h2>訂正を別の版として追加</h2>
              <span className="pill">現在 {state.focusRevisions.length + 1} 版</span>
            </div>
            <p className="muted metric-hint">
              初答を書き換えるのではなく、新しい版として追記します。初答の記録は残ります。
            </p>
            <div className="field">
              <label htmlFor="revise-text">直したい対象箇所（{MAX_FOCUS_LENGTH}字以内）</label>
              <textarea
                id="revise-text"
                rows={3}
                value={reviseText}
                maxLength={MAX_FOCUS_LENGTH}
                placeholder="紙で直したあとの英文を、対象の一箇所だけ書きます"
                onChange={(e) => setReviseText(e.target.value)}
              />
              <p className="muted metric-hint">
                {reviseText.length} / {MAX_FOCUS_LENGTH} 字
              </p>
            </div>
            <div className="field">
              <label htmlFor="revise-note">何を変えたか（{MAX_REASON_LENGTH}字以内）</label>
              <input
                id="revise-note"
                type="text"
                value={reviseNote}
                maxLength={MAX_REASON_LENGTH}
                placeholder="例: 動詞を過去形にした"
                onChange={(e) => setReviseNote(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="secondary full"
              disabled={!validateFocusText(reviseText).ok || reviseNote.trim() === ''}
              onClick={() => {
                onRevise({
                  assignment_id: assignment.id,
                  version: state.focusRevisions.length + 2,
                  focus_text: reviseText.trim(),
                  note: reviseNote.trim(),
                })
                setReviseText('')
                setReviseNote('')
                say('訂正を新しい版として追記しました')
              }}
            >
              新しい版として保存
            </button>
            {state.focusRevisions.length > 0 && (
              <ul className="answer-list">
                {state.focusRevisions.map((r) => (
                  <li key={r.version}>
                    <span className="answer-no">v{r.version}</span>
                    <span className="cell-en">{r.focus_text}</span>
                    <span className="muted">{r.note}</span>
                  </li>
                ))}
              </ul>
            )}
            {latest !== state.focus && (
              <p className="muted metric-hint">最新版: v{latest.version}</p>
            )}
          </div>
        </div>
      </>
    )
  }

  return (
    <>
      <Head
        eyebrow="STRUCTURED INPUT"
        title="全文ではなく、一箇所だけ登録する。"
        text="紙に書いた作文のうち、いちばん自信がない一箇所を写します。確定すると上書きできません。"
      />
      <div className="grid">
        <div className="card span7">
          <div className="field">
            <label htmlFor="fs-meaning">伝えたい意味（日本語）</label>
            <textarea
              id="fs-meaning"
              rows={2}
              value={meaning}
              placeholder="例: 先週末に祖母の家へ行ったことを伝えたい"
              onChange={(e) => setMeaning(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="fs-text">自信がない一箇所（英語・{MAX_FOCUS_LENGTH}字以内）</label>
            <textarea
              id="fs-text"
              rows={3}
              value={text}
              maxLength={MAX_FOCUS_LENGTH}
              placeholder="紙に書いた英文から、気になる一文だけを写します"
              aria-describedby="fs-text-count"
              onChange={(e) => setText(e.target.value)}
            />
            <p id="fs-text-count" className="muted metric-hint">
              {text.length} / {MAX_FOCUS_LENGTH} 字
              {!textCheck.ok && text.length > 0 ? ` — ${textCheck.reason}` : ''}
            </p>
          </div>

          <div className="field">
            <label htmlFor="fs-cat">自己分類（先生が管理する分類から選びます）</label>
            <select id="fs-cat" value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="">選んでください</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="fs-conf">この箇所が正しいという確信度（0〜100）</label>
            <div className="range-row">
              <input
                id="fs-conf"
                type="range"
                min={0}
                max={100}
                step={5}
                value={confidence}
                onChange={(e) => setConfidence(Number(e.target.value))}
              />
              <output htmlFor="fs-conf">{confidence} / 100</output>
            </div>
          </div>

          <div className="field">
            <label htmlFor="fs-photo" style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
              <input
                id="fs-photo"
                type="checkbox"
                checked={photo}
                onChange={(e) => setPhoto(e.target.checked)}
              />
              紙原稿の写真も提出する（任意）
            </label>
            <p className="muted metric-hint">
              写真は任意です。読み取り結果を自動で正本にはしません（ETL-FR-004）。
            </p>
          </div>

          <button
            type="button"
            className="primary full"
            disabled={!canSubmit}
            onClick={() => {
              onSubmit({
                assignment_id: assignment.id,
                intended_meaning: meaning.trim(),
                focus_text: text.trim(),
                self_category: cat,
                confidence,
                paper_image_attached: photo,
                version: 1,
              })
              say('初答を確定しました。以後は上書きできません')
            }}
          >
            <Lock size={16} aria-hidden="true" /> 初答として確定する（上書き不可）
          </button>
          {!canSubmit && (
            <p className="muted metric-hint">
              伝えたい意味・対象箇所・自己分類の3つがそろうと確定できます。
            </p>
          )}
        </div>

        <div className="card span5">
          <div className="card-head">
            <h2>なぜ全文を入力しないのか</h2>
          </div>
          <p className="muted">
            全文を渡すと、直すのが自分ではなく機械になります。ここで登録するのは
            「どこが」「なぜ気になるか」だけです。返ってくるのも位置と分類の候補だけで、
            直した英文は返りません。
          </p>
          <p className="notice" style={{ marginTop: 14 }}>
            確定後、内容を変えたいときは新しい版として追記します。初答の記録は消えません。
          </p>
        </div>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* 3. 自己診断と段階ヒント（ETL-FR-011/013/014/015/016）               */
/* ------------------------------------------------------------------ */

export function DiagnoseView({ assignment, categories, state, onReply, onOpenHint, say }) {
  const focusText = state.focus?.focus_text || ''
  const activeIds = useMemo(() => new Set(categories.map((c) => c.id)), [categories])
  const { candidates, discarded } = useMemo(
    () => runDetection(focusText, activeIds),
    [focusText, activeIds],
  )

  const reached = reachedHintLevel(state)
  const next = nextHintLevel(state)

  // ヒントは「確定した候補のカテゴリ」から引く。候補がなければ自己分類にフォールバックする
  const primaryCategoryId = candidates[0]?.error_category_id || state.focus?.self_category
  const category = categories.find((c) => c.id === primaryCategoryId) || null

  return (
    <>
      <Head
        eyebrow="SELF DIAGNOSIS"
        title="直すのは自分。返ってくるのは位置と種類だけ。"
        text="登録した一箇所に対して、先生が承認した検出規則をそのまま実行しています。"
      />

      <div className="grid">
        <div className="card span7">
          <div className="card-head">
            <h2>検出結果</h2>
            <span className="pill">
              規則 {candidates.length} 件ヒット{discarded.length ? ` / 破棄 ${discarded.length}` : ''}
            </span>
          </div>

          <p className="muted">登録した対象箇所</p>
          <p className="prompt-en">{focusText}</p>

          {candidates.length === 0 ? (
            <div className="notice">
              <strong>候補なし。</strong>
              <p style={{ margin: '8px 0 0' }}>
                登録された英文には、先生が承認した検出規則のどれも当てはまりませんでした。
                誤りがないとは限りません。この提出は教師確認キューへ送られます。
                自己分類「
                {categories.find((c) => c.id === state.focus?.self_category)?.label || '—'}
                」を手がかりに、下のヒントを自分で開いて確認してください。
              </p>
            </div>
          ) : (
            <ul className="candidate-list">
              {candidates.map((c) => {
                const [before, hit, after] = splitSpan(focusText, c.span_start, c.span_end)
                const label = categories.find((x) => x.id === c.error_category_id)?.label || c.error_category_id
                const reply = state.candidateReply[c.key]
                return (
                  <li key={c.key} className="candidate">
                    <div className="candidate-head">
                      <span className="big-label">{label}</span>
                      <StatusTag tone="neutral">
                        規則 {c.rule_id}・{c.span_start}〜{c.span_end}字
                      </StatusTag>
                    </div>
                    <SpanHighlight before={before} hit={hit} after={after} />
                    <p className="muted">{c.message_ja}</p>
                    <fieldset className="choice-row" aria-label={`${label}の候補への回答`}>
                      {[
                        ['agree', '同意する'],
                        ['disagree', '違うと思う'],
                        ['unknown', '分からない'],
                      ].map(([v, l]) => (
                        <button
                          key={v}
                          type="button"
                          className={`chip ${reply === v ? 'on' : ''}`}
                          aria-pressed={reply === v}
                          onClick={() => {
                            onReply({
                              assignment_id: assignment.id,
                              candidate_key: c.key,
                              error_category_id: c.error_category_id,
                              student_confirmation: v,
                            })
                            say('回答を記録しました。確定は先生の確認後です')
                          }}
                        >
                          {l}
                        </button>
                      ))}
                    </fieldset>
                  </li>
                )
              })}
            </ul>
          )}

          <p className="muted metric-hint">
            ここでは修正文を生成しません。返すのは位置とカテゴリ候補だけです（ETL-AC-002）。
          </p>
        </div>

        <div className="card span5">
          <div className="card-head">
            <h2>段階ヒント</h2>
            <StatusTag tone={reached === 'H0' ? 'ok' : 'neutral'}>到達段階 {reached}</StatusTag>
          </div>

          <ol className="hint-list">
            <li className={`hint-step ${reached === 'H0' ? 'now' : 'done'}`}>
              <div className="hint-head">
                <b>H0 ヒントなし</b>
                <span className="muted">起点</span>
              </div>
              <p className="muted">まだ何も開いていません。自力で直せたらここで終わりです。</p>
            </li>
            {HINT_LEVELS.map((lv) => {
              const opened = state.hints[lv]
              const hint = category?.hints?.find((h) => h.level === lv)
              const isNext = next === lv
              return (
                <li key={lv} className={`hint-step ${opened ? 'done' : isNext ? 'now' : ''}`}>
                  <div className="hint-head">
                    <b>
                      {lv} {hint?.label_ja || ''}
                    </b>
                    {opened ? (
                      <span className="muted">
                        {new Date(opened.requested_at).toLocaleTimeString('ja-JP')} に開封
                      </span>
                    ) : (
                      <span className="muted">未開封</span>
                    )}
                  </div>
                  {opened ? (
                    <>
                      <p className="muted">{hint?.purpose_ja}</p>
                      <p>{hint?.body_ja}</p>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="ghost"
                      disabled={!isNext || !hint}
                      onClick={() => {
                        onOpenHint({
                          assignment_id: assignment.id,
                          level: lv,
                          content_id: hint.content_id,
                          error_category_id: category.id,
                        })
                        say(`${lv} を開きました。開封段階と時刻を記録します`)
                      }}
                    >
                      <Search size={14} aria-hidden="true" />
                      {isNext ? `${lv} を開く` : `${lv} は前の段階を開くと使えます`}
                    </button>
                  )}
                </li>
              )
            })}
          </ol>

          {!category && (
            <EmptyState>
              自己分類が未登録のため、ヒントを引く分類が決まりません。先生に相談してください。
            </EmptyState>
          )}

          <p className="notice" style={{ marginTop: 14 }}>
            {assignment.allow_answer_display
              ? '正解文は、紙での自己修正を提出したあとに表示できます。'
              : '正解文の表示はこの課題では許可されていません（ETL-FR-016）。'}
          </p>
        </div>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* 4. 紙で自己修正（ETL-FR-017）                                       */
/* ------------------------------------------------------------------ */

export function ReviseView({ assignment, reasons, state, onStartTimer, onSave, say }) {
  const [reason, setReason] = useState('')
  const [free, setFree] = useState('')
  const [done, setDone] = useState(false)
  const elapsed = useElapsedSeconds(state.reviseStartedAt)
  const left = remaining(assignment.revise_minutes * 60, elapsed)
  const reached = reachedHintLevel(state)
  const saved = state.revision

  return (
    <>
      <Head
        eyebrow="BACK TO PAPER"
        title="別の色で、自分の手で直す。"
        text={`開いたヒントは ${reached} までです。元の文は消さず、横に修正理由も書き残してください。`}
      />

      <div className="grid">
        <div className="card span5">
          <div className="timer">
            {state.reviseStartedAt ? (
              <>
                <div className="big-number">{formatClock(left)}</div>
                <p className="muted">端末を伏せて紙に戻ります（{assignment.revise_minutes}分）</p>
              </>
            ) : (
              <>
                <div className="big-number">{formatClock(assignment.revise_minutes * 60)}</div>
                <button type="button" className="primary" onClick={onStartTimer}>
                  紙での修正を始める
                </button>
              </>
            )}
          </div>
          <ul className="paper-todo">
            <li>
              <b>元の文は消さない。</b>
              <span className="row-sub">別の色で、直した形を横に書きます。</span>
            </li>
            <li>
              <b>直した理由を1行で書く。</b>
              <span className="row-sub">思い出した規則、気づいたきっかけを書きます。</span>
            </li>
            <li>
              <b>残った疑問も書く。</b>
              <span className="row-sub">分からないまま提出してかまいません。</span>
            </li>
          </ul>
        </div>

        <div className="card span7">
          <div className="card-head">
            <h2>修正理由の登録</h2>
            {saved && <StatusTag tone="ok">登録済み</StatusTag>}
          </div>

          {saved ? (
            <>
              <p className="muted">選んだ理由</p>
              <p className="big-label">
                {reasons.find((r) => r.id === saved.student_reason_category)?.label || '—'}
              </p>
              {saved.free_text && <p>{saved.free_text}</p>}
              <p className="muted metric-hint">
                到達ヒント段階 {saved.reached_hint} / 登録時刻{' '}
                {new Date(saved.submitted_at).toLocaleString('ja-JP')}
              </p>
              <p className="notice" style={{ marginTop: 14 }}>
                この記録は上書きされません。3・14・28日後の転移課題へ進めます。
              </p>
            </>
          ) : (
            <>
              <div className="field">
                <label htmlFor="rev-reason">修正理由（既定カテゴリから選択）</label>
                <select id="rev-reason" value={reason} onChange={(e) => setReason(e.target.value)}>
                  <option value="">選んでください</option>
                  {reasons.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </select>
                {reason && (
                  <p className="muted metric-hint">
                    {reasons.find((r) => r.id === reason)?.definition}
                  </p>
                )}
              </div>

              <div className="field">
                <label htmlFor="rev-free">補足（{MAX_REASON_LENGTH}字以内・任意）</label>
                <input
                  id="rev-free"
                  type="text"
                  value={free}
                  maxLength={MAX_REASON_LENGTH}
                  placeholder="例: last week があるので過去形にした"
                  onChange={(e) => setFree(e.target.value)}
                />
                <p className="muted metric-hint">
                  {free.length} / {MAX_REASON_LENGTH} 字
                </p>
              </div>

              <div className="field">
                <label htmlFor="rev-done" style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                  <input
                    id="rev-done"
                    type="checkbox"
                    checked={done}
                    onChange={(e) => setDone(e.target.checked)}
                  />
                  紙への書き込みを終えた
                </label>
              </div>

              <button
                type="button"
                className="primary full"
                disabled={reason === '' || !done}
                onClick={() => {
                  onSave({
                    assignment_id: assignment.id,
                    student_reason_category: reason,
                    free_text: free.trim(),
                    paper_completed: true,
                    reached_hint: reached,
                  })
                  say('修正理由を登録しました')
                }}
              >
                修正理由を登録する
              </button>
            </>
          )}
        </div>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* 5. 遅延転移（ETL-FR-021〜025 / ETL-AC-006/007）                     */
/* ------------------------------------------------------------------ */

export function TransferView({ queue, today, categories, onRecord, say }) {
  const [notes, setNotes] = useState({})
  const mastery = masteryLabel(queue)

  return (
    <>
      <Head
        eyebrow="DELAYED TRANSFER"
        title="直せたかではなく、後日ひとりで使えたか。"
        text="話題・読み手・技能のうち最低1つを変えた課題を、支援なしで紙に書きます。"
        actions={
          <StatusTag tone={mastery.tone}>
            {mastery.label}
          </StatusTag>
        }
      />

      <div className="grid">
        <div className="card span12">
          <div className="card-head">
            <h2>転移課題キュー</h2>
            <span className="pill">
              <CalendarClock size={12} aria-hidden="true" /> 今日 {formatJa(today)}
            </span>
          </div>
          <p className="muted metric-hint">{mastery.note}</p>

          {queue.length === 0 ? (
            <EmptyState>紙での修正理由を登録すると、転移課題が作られます。</EmptyState>
          ) : (
            queue.map((q) => {
              const due = q.due_date <= today
              const recorded = q.outcome !== 'pending' && q.outcome !== 'carried_over'
              const catLabel =
                categories.find((c) => c.id === q.error_category)?.label || q.error_category
              return (
                <div className="transfer-row" key={q.context_key}>
                  <div>
                    <div className="row-title">
                      {q.interval_days}日後 · {formatJa(q.due_date)}
                      {q.carried_over_from && (
                        <span className="muted"> （{formatJa(q.carried_over_from)}から繰り越し）</span>
                      )}
                    </div>
                    <div className="row-sub">{q.template?.prompt_ja || `${catLabel}を別の文脈で再産出`}</div>
                    <div className="row-sub">
                      変える要素:{' '}
                      {(q.template?.changed_dimensions || []).map((d) => (
                        <span className="chip" key={d} style={{ marginRight: 6 }}>
                          {DIMENSION_LABEL[d] || d}
                        </span>
                      ))}
                      <span className="muted">／ 支援は使いません</span>
                    </div>
                  </div>
                  <div>
                    <fieldset
                      className="choice-row"
                      disabled={!due || recorded}
                      aria-label={`${q.interval_days}日後の課題の結果`}
                    >
                      {RESULT_CHOICES.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className={`chip ${q.outcome === c.outcome ? 'on' : ''}`}
                          aria-pressed={q.outcome === c.outcome}
                          onClick={() => {
                            onRecord({
                              context_key: q.context_key,
                              error_category: q.error_category,
                              transfer_template_id: q.transfer_template_id,
                              interval_days: q.interval_days,
                              due_date: q.due_date,
                              outcome: c.outcome,
                              support_level: c.support_level,
                              student_reason: notes[q.context_key] || '',
                            })
                            say(`${q.interval_days}日後の結果を記録しました`)
                          }}
                        >
                          {c.label}
                        </button>
                      ))}
                    </fieldset>
                    {!due && (
                      <p className="muted metric-hint">
                        {formatJa(q.due_date)} になると入力できます
                      </p>
                    )}
                    {recorded && (
                      <p className="muted metric-hint">
                        記録済み: {OUTCOME_LABEL[q.outcome]}
                      </p>
                    )}
                    {due && !recorded && (
                      <div className="field" style={{ marginBottom: 0 }}>
                        <label htmlFor={`note-${q.context_key}`} className="visually-hidden">
                          気づいたこと
                        </label>
                        <input
                          id={`note-${q.context_key}`}
                          type="text"
                          maxLength={MAX_REASON_LENGTH}
                          value={notes[q.context_key] || ''}
                          placeholder="気づいたこと（任意・60字以内）"
                          onChange={(e) =>
                            setNotes((n) => ({ ...n, [q.context_key]: e.target.value }))
                          }
                        />
                      </div>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* 6. 個人履歴（画面要件7。順位化しない）                              */
/* ------------------------------------------------------------------ */

export function HistoryView({ state, categories, reasons, queue }) {
  const reached = reachedHintLevel(state)
  const versions = [state.focus, ...state.focusRevisions].filter(Boolean)

  return (
    <>
      <Head
        eyebrow="MY RECORD"
        title="自分の記録。"
        text="他の人との比較や順位は出しません。自分の誤りと、どの支援で直せたかだけを見ます。"
      />
      <div className="grid">
        <div className="card span6">
          <div className="card-head">
            <h2>今日の課題</h2>
            <StatusTag tone={reached === 'H0' ? 'ok' : 'neutral'}>到達ヒント {reached}</StatusTag>
          </div>
          {state.focus ? (
            <>
              <p className="muted">対象箇所</p>
              <p className="prompt-en">{state.focus.focus_text}</p>
              <ul className="answer-list">
                <li>
                  <span className="answer-no">分</span>
                  <span>自己分類</span>
                  <span>
                    {categories.find((c) => c.id === state.focus.self_category)?.label || '—'}
                  </span>
                </li>
                <li>
                  <span className="answer-no">確</span>
                  <span>確信度</span>
                  <span>{state.focus.confidence} / 100</span>
                </li>
                <li>
                  <span className="answer-no">版</span>
                  <span>版数</span>
                  <span>{versions.length} 版</span>
                </li>
                <li>
                  <span className="answer-no">理</span>
                  <span>修正理由</span>
                  <span>
                    {reasons.find((r) => r.id === state.revision?.student_reason_category)?.label ||
                      '未登録'}
                  </span>
                </li>
              </ul>
            </>
          ) : (
            <EmptyState>まだ着目箇所を登録していません。</EmptyState>
          )}
        </div>

        <div className="card span6">
          <div className="card-head">
            <h2>ヒントの開封記録</h2>
            <CircleHelp size={16} aria-hidden="true" />
          </div>
          <ul className="answer-list">
            {['H0', ...HINT_LEVELS].map((lv) => {
              const opened = lv === 'H0' ? null : state.hints[lv]
              const usedH0 = lv === 'H0'
              return (
                <li key={lv}>
                  <span className="answer-no">{lv}</span>
                  <span>{usedH0 ? '自力で開始' : opened ? '開封' : '未使用'}</span>
                  <span className="muted">
                    {opened ? new Date(opened.requested_at).toLocaleTimeString('ja-JP') : '—'}
                  </span>
                </li>
              )
            })}
          </ul>
          <p className="muted metric-hint">
            H1 で直せた場合、H2 以降は「未使用」として残ります（ETL-AC-004）。
          </p>
        </div>

        <div className="card span12">
          <div className="card-head">
            <h2>転移の記録</h2>
            <ShieldCheck size={16} aria-hidden="true" />
          </div>
          {queue.length === 0 ? (
            <EmptyState>転移課題はまだ作られていません。</EmptyState>
          ) : (
            <div className="table-scroll">
              <table className="table">
                <caption className="visually-hidden">自分の転移課題の結果</caption>
                <thead>
                  <tr>
                    <th scope="col">間隔</th>
                    <th scope="col">期限</th>
                    <th scope="col">変える要素</th>
                    <th scope="col">結果</th>
                    <th scope="col">支援</th>
                  </tr>
                </thead>
                <tbody>
                  {queue.map((q) => (
                    <tr key={q.context_key}>
                      <th scope="row">{q.interval_days}日後</th>
                      <td>{formatJa(q.due_date)}</td>
                      <td>
                        {(q.template?.changed_dimensions || [])
                          .map((d) => DIMENSION_LABEL[d] || d)
                          .join('・')}
                      </td>
                      <td>{OUTCOME_LABEL[q.outcome]}</td>
                      <td>{q.support_level === 'hinted' ? 'あり' : 'なし'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
