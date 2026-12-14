import { ActionIcon, Button, Popover, Switch, TextInput } from '@mantine/core'
import { Bold, Check, Heading2, Highlighter, Italic, List, Plus, Quote, Redo2, Table2, Undo2, X } from 'lucide-react'
import { useState } from 'react'

const commands = [
  ['heading', '見出し', Heading2], ['bold', '太字', Bold], ['italic', '斜体', Italic],
  ['list', '箇条書き', List], ['quote', '引用', Quote], ['table', '表を挿入', Table2],
  ['undo', '元に戻す', Undo2], ['redo', 'やり直す', Redo2],
] as const
export type Command = typeof commands[number][0]

export function Toolbar({ run }: { run: (command: Command) => void }) {
  return <div className="toolbar" role="group" aria-label="書式と編集">
    {commands.map(([action, label, Icon]) => <ActionIcon key={action} variant="subtle" color="gray"
      aria-label={label} title={label} onMouseDown={event => event.preventDefault()} onClick={() => run(action)}>
      <Icon size={17} strokeWidth={1.9} />
    </ActionIcon>)}
  </div>
}

const colors = { blue: '青', purple: '紫', mint: '緑', amber: '黄', rose: '赤' }
type Color = keyof typeof colors
export type Rule = { term: string, color: Color }
export type Matcher = (text: string) => { start: number, end: number, className: string }[]
export type EditorProps = { initial: string, matcher: Matcher, onChange: (markdown: string) => void }

// 同じ位置で複数の語が一致したら長い語を優先。入力は正規表現ではなく文字列として扱う。
export function makeMatcher(rules: Rule[]): Matcher {
  if (!rules.length) return () => []
  const classes = new Map(rules.map(rule => [rule.term, `hit ${rule.color}`]))
  const pattern = [...classes.keys()].sort((a, b) => b.length - a.length)
    .map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
  const regex = new RegExp(pattern, 'g')
  return text => Array.from(text.matchAll(regex), match => ({
    start: match.index, end: match.index + match[0].length, className: classes.get(match[0])!,
  }))
}

export function Highlights({ rules, enabled, onChange }: {
  rules: Rule[], enabled: boolean, onChange: (rules: Rule[], enabled: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const [term, setTerm] = useState('')
  const [color, setColor] = useState<Color>('mint')
  const keyword = term.trim()
  const exists = rules.some(rule => rule.term === keyword)
  return <div className="highlights">
    <div className="switch-label"><Highlighter size={17} /> ハイライト
      <Switch size="sm" checked={enabled} aria-label="ハイライトを表示" onChange={event => onChange(rules, event.currentTarget.checked)} />
    </div>
    <div className="chips">
      {rules.map(rule => <button key={rule.term} className={`chip hit ${rule.color}`} type="button"
        title={`${rule.term} を削除`} aria-label={`${rule.term} を削除`}
        onClick={() => onChange(rules.filter(r => r !== rule), enabled)}>
        {rule.term}<X size={12} />
      </button>)}
      <Popover opened={open} onChange={setOpen} position="bottom-start" shadow="md" radius="md" trapFocus>
        <Popover.Target><button className="add-chip" onClick={() => setOpen(!open)}><Plus size={14} />追加</button></Popover.Target>
        <Popover.Dropdown>
          <form className="keyword-form" onSubmit={event => {
            event.preventDefault()
            if (!keyword) return
            onChange([...rules.filter(rule => rule.term !== keyword), { term: keyword, color }], true)
            setTerm(''); setOpen(false)
          }}>
            <TextInput data-autofocus label="強調する文字列" placeholder="例：3bet" maxLength={40} value={term}
              onChange={event => setTerm(event.currentTarget.value)} />
            <div className="palette">{(Object.keys(colors) as Color[]).map(key =>
              <button type="button" key={key} className={`swatch ${key}`} aria-label={colors[key]} aria-pressed={color === key}
                onClick={() => setColor(key)}>{key === color && <Check size={17} />}</button>)}</div>
            <Button type="submit" fullWidth size="xs" disabled={!keyword}>{exists ? '色を変更' : '追加する'}</Button>
          </form>
        </Popover.Dropdown>
      </Popover>
    </div>
  </div>
}
