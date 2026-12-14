import { defaultKeymap, history, historyKeymap, redo, undo } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { syntaxTree } from '@codemirror/language'
import { EditorState, StateEffect, StateField, type Range } from '@codemirror/state'
import { Decoration, EditorView, keymap, WidgetType } from '@codemirror/view'
import { useLayoutEffect, useRef } from 'react'
import { Toolbar, type Command, type EditorProps, type Matcher } from './controls'

const focus = StateEffect.define<boolean>()
const keywords = StateEffect.define<Matcher>()
type Cell = { text: string, pos: number }

class TablePreview extends WidgetType {
  constructor(readonly rows: Cell[][], readonly match: Matcher) { super() }
  toDOM(view: EditorView) {
    const container = document.createElement('div')
    container.className = 'table-preview'
    const table = container.appendChild(document.createElement('table'))
    this.rows.forEach((row, index) => {
      const tr = table.insertRow()
      for (const { text, pos } of row) {
        const cell = tr.appendChild(document.createElement(index ? 'td' : 'th'))
        let offset = 0
        for (const span of this.match(text)) {
          cell.append(text.slice(offset, span.start))
          const mark = cell.appendChild(document.createElement('span'))
          mark.className = span.className
          mark.textContent = text.slice(span.start, span.end)
          offset = span.end
        }
        cell.append(text.slice(offset))
        cell.onclick = () => {
          view.focus()
          view.dispatch({ selection: { anchor: pos }, scrollIntoView: true })
        }
      }
    })
    return container
  }
}

// 編集行の構文は原文に戻す。表のように高さが変わる装飾はビューの描画前に確定する。
function preview(state: EditorState, focused: boolean, match: Matcher) {
  const { doc, selection } = state
  const first = doc.lineAt(selection.main.from).from
  const last = doc.lineAt(selection.main.to).to
  const ranges: Range<Decoration>[] = []
  const excluded: [number, number][] = []
  syntaxTree(state).iterate({ enter(ref) {
    const { name, from, to } = ref
    const editing = focused && from <= last && to >= first
    if (['InlineCode', 'FencedCode', 'CodeBlock', 'URL'].includes(name)) {
      excluded.push([from, to])
      return false
    }
    if (name === 'Table' && !editing) {
      const rows = [ref.node.getChild('TableHeader')!, ...ref.node.getChildren('TableRow')]
        .map(row => row.getChildren('TableCell').map(cell => ({ text: state.sliceDoc(cell.from, cell.to), pos: cell.from })))
      // 空セルがある場合は列をずらさず、原文をそのまま表示する。
      if (rows.every(row => row.length > 0 && row.length === rows[0].length)) {
        const widget = new TablePreview(rows, match)
        ranges.push(Decoration.replace({ block: true, widget }).range(from, to))
        excluded.push([from, to])
        return false
      }
    }
    if (name.startsWith('ATXHeading')) {
      ranges.push(Decoration.line({ class: 'md-heading' }).range(doc.lineAt(from).from))
    } else if (name === 'StrongEmphasis' || name === 'Emphasis') {
      ranges.push(Decoration.mark({ tagName: name === 'StrongEmphasis' ? 'strong' : 'em' }).range(from, to))
    } else if (!editing) {
      if (name === 'HeaderMark' || name === 'EmphasisMark') {
        const space = name === 'HeaderMark' && state.sliceDoc(to, to + 1) === ' ' ? 1 : 0
        ranges.push(Decoration.replace({}).range(from, to + space))
      } else if (name === 'ListMark' && to - from === 1) {
        ranges.push(Decoration.mark({ class: 'md-bullet' }).range(from, to))
      } else if (name === 'QuoteMark') {
        ranges.push(Decoration.mark({ class: 'md-quote' }).range(from, to))
      }
    }
  } })
  let pos = 0
  for (const span of match(doc.toString())) {
    while (pos < excluded.length && excluded[pos][1] <= span.start) pos++
    if (pos === excluded.length || excluded[pos][0] >= span.end) {
      ranges.push(Decoration.mark({ class: span.className }).range(span.start, span.end))
    }
  }
  return Decoration.set(ranges, true)
}

function liveMarkdown(initial: Matcher) {
  return StateField.define({
    create: state => ({ focused: false, match: initial, decorations: preview(state, false, initial) }),
    update(previous, tr) {
      let { focused, match } = previous
      for (const effect of tr.effects) {
        if (effect.is(focus)) focused = effect.value
        if (effect.is(keywords)) match = effect.value
      }
      if (!tr.docChanged && !tr.selection && focused === previous.focused && match === previous.match &&
          syntaxTree(tr.startState) === syntaxTree(tr.state)) return previous
      return { focused, match, decorations: preview(tr.state, focused, match) }
    },
    provide: field => EditorView.decorations.from(field, state => state.decorations),
  })
}

function format(view: EditorView, action: Command) {
  view.focus()
  if (action === 'undo') return undo(view)
  if (action === 'redo') return redo(view)
  const { doc, selection } = view.state
  let { from, to } = selection.main
  let insert: string, anchor: number, head: number
  if (action === 'table') {
    const prefix = from ? '\n\n' : ''
    insert = prefix + '| 位置 | ハンド | アクション |\n| --- | --- | --- |\n| BTN | AA | Open |\n\n'
    anchor = from + prefix.length + 2
    head = anchor + 2
  } else if (action === 'bold' || action === 'italic') {
    const token = action === 'bold' ? '**' : '*'
    const text = doc.sliceString(from, to) || (action === 'bold' ? '太字' : '斜体')
    const remove = from >= token.length && doc.sliceString(from - token.length, from) === token && doc.sliceString(to, to + token.length) === token
    if (remove) { from -= token.length; to += token.length }
    insert = remove ? text : token + text + token
    anchor = from + (remove ? 0 : token.length)
    head = anchor + text.length
  } else {
    const prefix = { heading: '## ', list: '- ', quote: '> ' }[action]
    from = doc.lineAt(from).from
    to = doc.lineAt(to).to
    const lines = doc.sliceString(from, to).split('\n')
    const remove = lines.every(line => line.startsWith(prefix))
    insert = lines.map(line => remove ? line.slice(prefix.length) : prefix + line).join('\n')
    anchor = head = from + insert.length
  }
  view.dispatch({ changes: { from, to, insert }, selection: { anchor, head }, scrollIntoView: true, userEvent: 'input' })
  return true
}

export function SourceEditor({ initial, matcher, onChange }: EditorProps) {
  const root = useRef<HTMLDivElement>(null)
  const current = useRef<EditorView | null>(null)
  useLayoutEffect(() => {
    const view = current.current = new EditorView({
      parent: root.current!, doc: initial,
      extensions: [
        markdown({ base: markdownLanguage }), history(), EditorView.lineWrapping,
        EditorView.contentAttributes.of({ 'aria-label': 'CodeMirrorでメモを編集', spellcheck: 'false' }),
        keymap.of([{ key: 'Mod-b', run: view => format(view, 'bold') }, { key: 'Mod-i', run: view => format(view, 'italic') }, ...defaultKeymap, ...historyKeymap]),
        EditorView.focusChangeEffect.of((_, active) => focus.of(active)), liveMarkdown(matcher),
        EditorView.updateListener.of(update => { if (update.docChanged) onChange(update.state.doc.toString()) }),
      ],
    })
    return () => view.destroy()
  }, [])
  useLayoutEffect(() => { current.current?.dispatch({ effects: keywords.of(matcher) }) }, [matcher])
  return <>
    <Toolbar run={action => format(current.current!, action)} />
    <div className="note source-content" ref={root} />
  </>
}
