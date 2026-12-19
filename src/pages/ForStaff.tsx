// "Сотрудникам": company rules for staff and the desktop app download.
import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { db, useTable } from '../lib/store'
import { DEFAULT_STAFF_RULES } from '../lib/seed'
import { ErrorBox, Modal, useAction } from '../components/ui'
import { AppDownload } from '../components/AppDownload'
import QuizCard from '../components/Quiz'
import { SignatureCard } from '../components/Signatures'
import { InstallApp } from '../components/InstallApp'

/** Minimal text format: "# Заголовок", "- пункт", blank line = new paragraph */
export function RulesText({ text }: { text: string }) {
  const blocks: { kind: 'h' | 'p' | 'ul'; lines: string[] }[] = []
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    const last = blocks[blocks.length - 1]
    if (!line) { blocks.push({ kind: 'p', lines: [] }); continue }
    if (line.startsWith('#')) blocks.push({ kind: 'h', lines: [line.replace(/^#+\s*/, '')] })
    else if (/^[-•*]\s+/.test(line)) {
      const item = line.replace(/^[-•*]\s+/, '')
      if (last?.kind === 'ul') last.lines.push(item)
      else blocks.push({ kind: 'ul', lines: [item] })
    } else if (last?.kind === 'p') last.lines.push(line)
    else blocks.push({ kind: 'p', lines: [line] })
  }
  return (
    <div className="rules">
      {blocks.filter(b => b.lines.length).map((b, i) =>
        b.kind === 'h' ? <h3 key={i}>{b.lines[0]}</h3>
          : b.kind === 'ul' ? <ul key={i}>{b.lines.map((l, j) => <li key={j}>{l}</li>)}</ul>
            : <p key={i}>{b.lines.join(' ')}</p>)}
    </div>
  )
}

export default function ForStaff() {
  const { can } = useAuth()
  const { rows } = useTable('company_info')
  const [edit, setEdit] = useState(false)
  const c = rows[0]
  const rules = c?.settings?.staff_rules || DEFAULT_STAFF_RULES

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="hero">
        <div className="truck">📋</div>
        <h1>Сотрудникам</h1>
        <div className="sub">Правила компании и всё, что нужно для работы</div>
      </div>
      <div className="grid wb-grid" style={{ alignItems: 'start' }}>
        <div className="card stack">
          <div className="row between">
            <h2 style={{ margin: 0 }}>📜 Правила компании</h2>
            {can('company') && c && <button className="ghost" onClick={() => setEdit(true)}>Изменить</button>}
          </div>
          <RulesText text={rules} />
          <div className="muted small">Незнание правил не освобождает от ответственности.</div>
        </div>
        <div className="stack" style={{ gap: 16 }}>
          <SignatureCard />
          <QuizCard />
          <InstallApp />
          <div className="card stack">
            <h2 style={{ margin: 0 }}>💻 Приложение для компьютера</h2>
            <div className="muted">Рабочий кабинет в отдельном окне: путевые, рейсы и зарплата всегда под рукой.</div>
            <AppDownload />
          </div>
        </div>
      </div>
      {edit && c && <RulesModal value={rules} onClose={() => setEdit(false)} />}
    </div>
  )
}

function RulesModal({ value, onClose }: { value: string; onClose: () => void }) {
  const { rows } = useTable('company_info')
  const [text, setText] = useState(value)
  const { busy, error, run } = useAction()
  return (
    <Modal title="Правила для сотрудников" onClose={onClose}>
      <div className="stack">
        <div className="muted small">«# Заголовок» начинает раздел, «- текст» делает пункт списка, пустая строка разделяет абзацы.</div>
        <textarea rows={18} value={text} onChange={e => setText(e.target.value)} style={{ fontFamily: 'inherit' }} />
      </div>
      <div className="mt"><ErrorBox error={error} /></div>
      <div className="row mt between">
        <button className="ghost" onClick={() => setText(DEFAULT_STAFF_RULES)}>Вернуть стандартные</button>
        <div className="row">
          <button onClick={onClose}>Отмена</button>
          <button className="primary" disabled={busy} onClick={() => run(async () => {
            const settings = { ...(rows[0]?.settings ?? {}), staff_rules: text }
            await db.update('company_info', 1, { settings, updated_at: new Date().toISOString() })
            onClose()
          })}>Сохранить</button>
        </div>
      </div>
    </Modal>
  )
}
