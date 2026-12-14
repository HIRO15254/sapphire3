import '@mantine/core/styles.css'
import '@mantine/tiptap/styles.css'
import './style.css'
import { Button, MantineProvider, Modal, SegmentedControl, createTheme } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { get, set } from 'idb-keyval'
import { ArrowLeft, ArrowRight, Check, CodeXml, Copy, HardDrive, PencilLine, RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Highlights, makeMatcher, type Rule } from './controls'
import { RichEditor } from './RichEditor'
import { SourceEditor } from './SourceEditor'

const example = `## Preflop
- Open 2: BTN A2o
- Open 2.5: CO JJ
- Open 3: BTN AA

## Postflop
- potover と donk は未観測
- x/r に bluff 未観測

## ショーダウン
| 位置 | ハンド | アクション |
| --- | --- | --- |
| CO | KQs | リバーでコール |
| BTN | 98s | x/r からオールイン |`

const sides = ['A', 'B'] as const
type Side = typeof sides[number]
type Notes = Record<Side, string> & { rules: Rule[], enabled: boolean }
const sample: Notes = { A: example, B: example, enabled: true, rules: [
  { term: 'BTN', color: 'blue' }, { term: 'CO', color: 'purple' },
  { term: 'x/r', color: 'amber' }, { term: 'bluff', color: 'rose' },
] }
const storageKey = 'sapphire:editor-comparison:1'
const theme = createTheme({ fontFamily: 'var(--font)', primaryColor: 'indigo', defaultRadius: 'md' })

function App({ initial, canStore }: { initial: Notes, canStore: boolean }) {
  const [notes, setNotes] = useState(initial)
  const [active, setActive] = useState<Side>('A')
  const [mode, setMode] = useState('edit')
  const [confirm, setConfirm] = useState<Side | 'reset'>('reset')
  const [opened, { open, close }] = useDisclosure()
  const [instance, setInstance] = useState({ A: 0, B: 0 })
  const [storage, setStorage] = useState(canStore ? 'このブラウザに自動保存' : '端末に保存できません')
  const [copyStatus, setCopyStatus] = useState<{ side: Side, ok: boolean } | null>(null)
  const matcher = useMemo(() => makeMatcher(notes.enabled ? notes.rules : []), [notes.rules, notes.enabled])
  const output = mode === 'output'

  useEffect(() => {
    if (!canStore) return
    let current = true
    const slow = window.setTimeout(() => setStorage('保存中…'), 400)
    set(storageKey, notes).then(
      () => { if (current) setStorage('このブラウザに保存済み') },
      () => { if (current) setStorage('端末に保存できません') },
    ).finally(() => clearTimeout(slow))
    return () => { current = false; clearTimeout(slow) }
  }, [canStore, notes])

  useEffect(() => {
    if (!copyStatus) return
    const id = window.setTimeout(() => setCopyStatus(null), 2200)
    return () => clearTimeout(id)
  }, [copyStatus])

  async function copy(side: Side) {
    try {
      await navigator.clipboard.writeText(notes[side])
      setCopyStatus({ side, ok: true })
    } catch {
      setMode('output')
      setCopyStatus({ side, ok: false })
    }
  }

  function requestReplacement(target: Side | 'reset') {
    setConfirm(target)
    open()
  }

  function replace() {
    if (confirm === 'reset') {
      setNotes(sample)
      setInstance({ A: instance.A + 1, B: instance.B + 1 })
    } else {
      const other = confirm === 'A' ? 'B' : 'A'
      setNotes({ ...notes, [confirm]: notes[other] })
      setInstance({ ...instance, [confirm]: instance[confirm] + 1 })
      setActive(confirm)
    }
    setCopyStatus(null)
    close()
  }

  return <>
    <header className="masthead"><div className="width header-content">
      <div className="brand">
        <svg width="30" height="28" viewBox="0 0 36 32" aria-hidden="true">
          <path fill="#3159db" d="M1 11 9 1h18l8 10-17 20z" />
          <path fill="#8aaeff" d="M1 11 9 1l4 10zM23 11l4-10 8 10z" />
          <path fill="#5c86fc" d="M9 1h18l-4 10H13zM1 11h12l5 20z" />
          <path fill="#2442ae" d="M23 11h12L18 31z" />
        </svg>
        Sapphire <span>エディター比較</span>
      </div>
      <div className="storage" role="status"><HardDrive size={15} />{storage}</div>
      <Button variant="default" size="xs" leftSection={<RotateCcw size={14} />} onClick={() => requestReplacement('reset')}>初期化</Button>
    </div></header>
    <main className="width">
      <div className="topline">
        <div><h1>同卓者メモ</h1><p className="subtitle">同じサンプルを、AとBで別々に編集できます。</p></div>
        <SegmentedControl className="modes" value={mode} onChange={setMode} data={[
          { value: 'edit', label: <span><PencilLine size={16} />編集</span> },
          { value: 'output', label: <span><CodeXml size={17} />Markdown出力</span> },
        ]} />
      </div>
      {!output && <Highlights rules={notes.rules} enabled={notes.enabled}
        onChange={(rules, enabled) => setNotes(prev => ({ ...prev, rules, enabled }))} />}
      <div className="mobile-only">
        <SegmentedControl fullWidth value={active} onChange={value => setActive(value as Side)}
          data={[{ value: 'A', label: 'A　CodeMirror 6' }, { value: 'B', label: 'B　Tiptap' }]} />
      </div>
      <div className="compare">
        {sides.map(side => {
          const source = side === 'A'
          const other = source ? 'B' : 'A'
          const Editor = source ? SourceEditor : RichEditor
          const Arrow = source ? ArrowRight : ArrowLeft
          const copied = copyStatus?.side === side
          return <section key={side} aria-labelledby={`name-${side}`} data-side={side} className={`panel ${side === active ? 'active' : ''}`}>
            <div className="panel-heading">
              <span className="letter">{side}</span>
              <h2 id={`name-${side}`}>{source ? 'CodeMirror 6' : 'Tiptap'}</h2>
              <span className="method">{source ? 'Markdown を直接編集' : 'リッチテキスト編集'}</span>
            </div>
            <div hidden={output} className="edit-area">
              <Editor key={instance[side]} initial={notes[side]} matcher={matcher}
                onChange={markdown => setNotes(prev => prev[side] === markdown ? prev : { ...prev, [side]: markdown })} />
            </div>
            {output && <pre className="source-output" tabIndex={0}>{notes[side]}</pre>}
            <footer>
              <button onClick={() => requestReplacement(other)} className="transfer"><Arrow size={16} />{other}に反映</button>
              <button onClick={() => copy(side)} aria-live="polite">
                {copied && copyStatus.ok ? <Check size={15} /> : <Copy size={15} />}
                {copied ? copyStatus.ok ? 'コピーしました' : '原文を選択してください' : 'Markdownをコピー'}
              </button>
            </footer>
          </section>
        })}
      </div>
      <p className="hint">{output ? '保存するMarkdownの原文です。ハイライトの色は含みません。' :
        <><span className="desktop-only">Aは</span><span className="mobile-only">{active === 'A' ? 'Aは' : 'Bは表のセルを直接編集できます。'}</span>
          <span className={active === 'B' ? 'desktop-only' : ''}>見出しや表をタップすると、その箇所のMarkdownが現れます。</span>
          <span className="desktop-only">Bは表のセルを直接編集できます。</span></>}</p>
      <div className="mobile-only storage" role="status"><HardDrive size={15} />{storage}</div>
    </main>
    <Modal opened={opened} onClose={close} centered size="sm" radius="lg"
      title={confirm === 'reset' ? 'サンプルに戻しますか？' : `${confirm} の内容を置き換えますか？`}>
      <p className="dialog-text">{confirm === 'reset' ? '両方のメモとハイライト設定を初期状態に戻します。' :
        `${confirm === 'A' ? 'B' : 'A'} のMarkdownを読み込みます。${confirm} の現在の内容は失われます。`}</p>
      <div className="dialog-buttons"><Button variant="default" onClick={close}>キャンセル</Button>
        <Button onClick={replace}>{confirm === 'reset' ? '初期化する' : '置き換える'}</Button></div>
    </Modal>
  </>
}

const root = createRoot(document.getElementById('root')!)
get<Notes>(storageKey).then(
  notes => root.render(<MantineProvider theme={theme}><App initial={notes ?? sample} canStore /></MantineProvider>),
  () => root.render(<MantineProvider theme={theme}><App initial={sample} canStore={false} /></MantineProvider>),
)
