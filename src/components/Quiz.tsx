// Rules test for trainees: take it on the "Сотрудникам" page; leadership edits questions and sees results.
import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth'
import { useTable } from '../lib/store'
import { fmtDateTime } from '../lib/calc'
import { getQuiz, getQuizAdmin, saveQuiz, submitQuiz, type QuizScore } from '../lib/quiz'
import type { QuizDef, QuizQuestion } from '../lib/seed'
import { ErrorBox, Field, Modal, useAction, useEmployees } from './ui'

export function useQuizResults() {
  const { rows } = useTable('quiz_results')
  const passedIds = new Set(rows.filter(r => r.passed).map(r => r.employee_id))
  return { rows, passed: (id: string) => passedIds.has(id) }
}

export default function QuizCard() {
  const { me, can } = useAuth()
  const { rows } = useQuizResults()
  const { name } = useEmployees()
  const [taking, setTaking] = useState(false)
  const [editing, setEditing] = useState(false)
  const [all, setAll] = useState(false)
  if (!me) return null
  const mine = rows.filter(r => r.employee_id === me.id).sort((a, b) => b.taken_at.localeCompare(a.taken_at))
  const best = mine.find(r => r.passed)
  const last = mine[0]
  const recent = [...rows].sort((a, b) => b.taken_at.localeCompare(a.taken_at)).slice(0, all ? 100 : 8)

  return (
    <div className="card stack">
      <div className="row between">
        <h2 style={{ margin: 0 }}>🎓 Тест по правилам</h2>
        {can('company') && <button className="ghost small" onClick={() => setEditing(true)}>✏️ Вопросы</button>}
      </div>
      <div className="muted">Проверьте, как вы знаете правила компании. Стажёрам тест нужен для повышения.</div>
      {best
        ? <div className="note small">✅ Тест сдан {fmtDateTime(best.taken_at)} ({best.score}/{best.total})</div>
        : last && <div className="small neg">Последняя попытка: {last.score}/{last.total}, не сдан</div>}
      <div><button className={best ? '' : 'primary'} onClick={() => setTaking(true)}>{best ? 'Пройти ещё раз' : mine.length ? 'Пересдать' : 'Пройти тест'}</button></div>
      {can('staff') && rows.length > 0 && (
        <div className="stack" style={{ gap: 4 }}>
          <b className="small">Результаты сотрудников</b>
          {recent.map(r => (
            <div key={r.id} className="row between small">
              <span>{name(r.employee_id)}</span>
              <span className={r.passed ? 'pos' : 'neg'}>{r.score}/{r.total} {r.passed ? 'сдал' : 'не сдал'} <span className="muted">· {fmtDateTime(r.taken_at)}</span></span>
            </div>
          ))}
          {rows.length > 8 && <button className="ghost small" onClick={() => setAll(!all)}>{all ? 'Свернуть' : 'Показать все'}</button>}
        </div>
      )}
      {taking && <TakeQuiz onClose={() => setTaking(false)} />}
      {editing && <EditQuiz onClose={() => setEditing(false)} />}
    </div>
  )
}

function TakeQuiz({ onClose }: { onClose: () => void }) {
  const { me } = useAuth()
  const [quiz, setQuiz] = useState<QuizDef | null>(null)
  const [answers, setAnswers] = useState<(number | null)[]>([])
  const [result, setResult] = useState<QuizScore | null>(null)
  const { busy, error, run } = useAction()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { run(async () => { const q = await getQuiz(); setQuiz(q); setAnswers(q.questions.map(() => null)) }) }, [])
  const left = answers.filter(a => a === null).length

  return (
    <Modal title="Тест по правилам" onClose={onClose}>
      {result ? (
        <div className="stack" style={{ alignItems: 'center', textAlign: 'center', padding: 12 }}>
          <div style={{ fontSize: 48 }}>{result.passed ? '🎉' : '📚'}</div>
          <h2 style={{ margin: 0 }}>{result.passed ? 'Тест сдан!' : 'Пока не сдан'}</h2>
          <div>Правильных ответов: <b>{result.score} из {result.total}</b> (нужно {result.pass_percent}%)</div>
          {!result.passed && <div className="muted small">Перечитайте правила. Пересдать можно через 10 минут.</div>}
          <button className="primary" onClick={onClose}>Готово</button>
        </div>
      ) : !quiz ? <div className="muted">{busy ? 'Загружаю вопросы…' : ''}<ErrorBox error={error} /></div>
        : quiz.questions.length === 0 ? <div className="muted">Руководство ещё не составило тест.</div> : (
        <div className="stack">
          {quiz.questions.map((q, i) => (
            <div key={i} className="quiz-q">
              <b>{i + 1}. {q.q}</b>
              {q.options.map((o, j) => (
                <label key={j} className="check">
                  <input type="radio" name={`q${i}`} checked={answers[i] === j} onChange={() => setAnswers(answers.map((a, k) => (k === i ? j : a)))} /> {o}
                </label>
              ))}
            </div>
          ))}
          <ErrorBox error={error} />
          <div className="row between">
            <span className="muted small">{left ? `Осталось ответить: ${left}` : 'Все ответы выбраны'}</span>
            <button className="primary" disabled={busy || left > 0} onClick={() => run(async () => setResult(await submitQuiz(answers, me!.id)))}>Проверить</button>
          </div>
        </div>
      )}
    </Modal>
  )
}

function EditQuiz({ onClose }: { onClose: () => void }) {
  const [def, setDef] = useState<QuizDef | null>(null)
  const { busy, error, run } = useAction()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { run(async () => setDef(await getQuizAdmin())) }, [])
  const upd = (i: number, p: Partial<QuizQuestion>) => def && setDef({ ...def, questions: def.questions.map((q, j) => (j === i ? { ...q, ...p } : q)) })

  return (
    <Modal title="Вопросы теста" onClose={onClose}>
      {!def ? <div className="muted">{busy ? 'Загружаю…' : ''}<ErrorBox error={error} /></div> : (
        <div className="stack">
          <div className="muted small">Варианты ответа пишите по одному на строку и отметьте правильный. Ответы сотрудникам не видны, тест проверяет сервер.</div>
          <div className="form" style={{ maxWidth: 260 }}>
            <Field label="Сколько % правильных нужно">
              <input type="number" min={1} max={100} value={def.pass_percent} onChange={e => setDef({ ...def, pass_percent: Math.max(1, Math.min(100, Number(e.target.value) || 80)) })} />
            </Field>
          </div>
          {def.questions.map((q, i) => (
            <div key={i} className="quiz-q">
              <div className="row" style={{ gap: 6 }}>
                <b>{i + 1}.</b>
                <input className="grow" value={q.q} placeholder="Вопрос" onChange={e => upd(i, { q: e.target.value })} />
                <button className="ghost" title="Удалить вопрос" onClick={() => setDef({ ...def, questions: def.questions.filter((_, j) => j !== i) })}>✕</button>
              </div>
              <textarea rows={Math.max(3, q.options.length)} value={q.options.join('\n')} placeholder={'Вариант 1\nВариант 2\nВариант 3'}
                onChange={e => upd(i, { options: e.target.value.split('\n'), correct: Math.min(q.correct ?? 0, Math.max(0, e.target.value.split('\n').length - 1)) })} />
              <label className="small">Правильный ответ:{' '}
                <select value={q.correct ?? 0} onChange={e => upd(i, { correct: Number(e.target.value) })}>
                  {q.options.map((o, j) => <option key={j} value={j}>{j + 1}. {o || '—'}</option>)}
                </select>
              </label>
            </div>
          ))}
          <div><button className="ghost" onClick={() => setDef({ ...def, questions: [...def.questions, { q: '', options: ['', ''], correct: 0 }] })}>+ Вопрос</button></div>
          <ErrorBox error={error} />
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button onClick={onClose}>Отмена</button>
            <button className="primary" disabled={busy} onClick={() => run(async () => {
              const questions = def.questions.map(q => {
                const kept = q.options.map((o, j) => ({ o: o.trim(), j })).filter(x => x.o)
                return { q: q.q.trim(), options: kept.map(x => x.o), correct: kept.findIndex(x => x.j === (q.correct ?? 0)) }
              }).filter(q => q.q && q.options.length >= 2)
              if (questions.some(q => q.correct < 0)) throw new Error('У каждого вопроса отметьте правильный ответ (он не может быть пустой строкой)')
              await saveQuiz({ questions, pass_percent: def.pass_percent })
              onClose()
            })}>Сохранить</button>
          </div>
        </div>
      )}
    </Modal>
  )
}
