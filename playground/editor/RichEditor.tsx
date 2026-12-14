import { RichTextEditor } from '@mantine/tiptap'
import { Extension } from '@tiptap/core'
import { TableKit } from '@tiptap/extension-table'
import { Markdown } from '@tiptap/markdown'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { useEffect } from 'react'
import { Toolbar, type Command, type EditorProps, type Matcher } from './controls'

// マークとして書き込まず、表示用のDecorationだけを付ける。
const key = new PluginKey<Matcher>('keywords')
const highlights = Extension.create({
  name: 'keywords',
  addProseMirrorPlugins() {
    return [new Plugin<Matcher>({
      key,
      state: { init: () => () => [], apply: (tr, prev) => tr.getMeta(key) ?? prev },
      props: {
        decorations(state) {
          const match = key.getState(state)!
          const spans: Decoration[] = []
          state.doc.descendants((node, pos) => {
            if (node.type.spec.code) return false
            if (!node.isText || node.marks.some(mark => mark.type.spec.code)) return
            for (const { start, end, className } of match(node.text!)) {
              spans.push(Decoration.inline(pos + start, pos + end, { class: className }))
            }
          })
          return DecorationSet.create(state.doc, spans)
        },
      },
    })]
  },
})

export function RichEditor({ initial, matcher, onChange }: EditorProps) {
  const editor = useEditor({
    extensions: [StarterKit.configure({ link: { openOnClick: false } }), TableKit, Markdown, highlights],
    content: initial,
    contentType: 'markdown',
    editorProps: { attributes: { 'aria-label': 'Tiptapでメモを編集', spellcheck: 'false' } },
    onCreate: ({ editor }) => onChange(editor.getMarkdown()),
    onUpdate: ({ editor }) => onChange(editor.getMarkdown()),
  })
  useEffect(() => {
    if (editor) editor.view.dispatch(editor.state.tr.setMeta(key, matcher))
  }, [editor, matcher])

  function format(command: Command) {
    if (!editor) return
    const chain = editor.chain().focus()
    switch (command) {
      case 'heading': return chain.toggleHeading({ level: 2 }).run()
      case 'bold': return chain.toggleBold().run()
      case 'italic': return chain.toggleItalic().run()
      case 'list': return chain.toggleBulletList().run()
      case 'quote': return chain.toggleBlockquote().run()
      case 'table': return chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
      case 'undo': return chain.undo().run()
      case 'redo': return chain.redo().run()
    }
  }
  return <RichTextEditor editor={editor} className="rich-editor" withTypographyStyles={false}>
    <Toolbar run={format} />
    <RichTextEditor.Content className="note rich-content" />
  </RichTextEditor>
}
