// Rules test. On the server the answers never reach the browser: questions come from quiz_get(),
// checking is done by quiz_submit(). In demo mode everything lives in this browser.
import { supabase } from './backend'
import { db } from './store'
import { DEFAULT_QUIZ, type QuizDef } from './seed'

const LS = 'gd-demo-quiz'
const demoQuiz = (): QuizDef => { try { return JSON.parse(localStorage.getItem(LS) ?? '') } catch { return DEFAULT_QUIZ } }

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase!.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}

/** Questions without answers */
export async function getQuiz(): Promise<QuizDef> {
  if (supabase) return rpc<QuizDef>('quiz_get')
  const q = demoQuiz()
  return { ...q, questions: q.questions.map(({ q, options }) => ({ q, options })) }
}

/** With answers, for editing (permission "company") */
export async function getQuizAdmin(): Promise<QuizDef> {
  return supabase ? rpc<QuizDef>('quiz_admin_get') : demoQuiz()
}

export async function saveQuiz(def: QuizDef) {
  if (supabase) await rpc('quiz_save', { questions: def.questions, pass_percent: def.pass_percent })
  else localStorage.setItem(LS, JSON.stringify(def))
}

export interface QuizScore { score: number; total: number; passed: boolean; pass_percent: number }

export async function submitQuiz(answers: (number | null)[], employeeId: string): Promise<QuizScore> {
  if (supabase) return rpc<QuizScore>('quiz_submit', { answers })
  const q = demoQuiz()
  const score = q.questions.filter((x, i) => answers[i] === x.correct).length
  const total = q.questions.length
  const passed = score * 100 >= q.pass_percent * total
  await db.insert('quiz_results', { employee_id: employeeId, score, total, passed, taken_at: new Date().toISOString() })
  return { score, total, passed, pass_percent: q.pass_percent }
}
