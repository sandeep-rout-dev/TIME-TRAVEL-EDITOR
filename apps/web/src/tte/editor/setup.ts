/** What every code editor here can do. Undo is missing on purpose: it goes through the project's history. */
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete'
import { defaultKeymap, indentWithTab } from '@codemirror/commands'
import { bracketMatching, foldGutter, foldKeymap, indentOnInput, syntaxHighlighting } from '@codemirror/language'
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search'
import { EditorState, type Extension } from '@codemirror/state'
import { drawSelection, dropCursor, highlightActiveLine, highlightActiveLineGutter, highlightSpecialChars, keymap, lineNumbers, rectangularSelection } from '@codemirror/view'
import { tagHighlighter, tags as t } from '@lezer/highlight'
import { textBase } from '../../editor/link.ts'

/** Five colours, each for one role. The colours themselves are in tte.css. */
const colours = tagHighlighter([
  { tag: [t.keyword, t.modifier, t.operatorKeyword, t.tagName, t.self, t.atom, t.bool, t.null], class: 'hl-key' },
  { tag: [t.string, t.special(t.string), t.regexp, t.attributeValue, t.url], class: 'hl-str' },
  { tag: [t.number, t.unit, t.color, t.escape], class: 'hl-num' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.function(t.definition(t.variableName)), t.className, t.typeName, t.attributeName, t.definition(t.propertyName), t.labelName], class: 'hl-fn' },
  { tag: [t.comment, t.meta, t.quote], class: 'hl-com' },
  { tag: t.heading, class: 'hl-head' },
  { tag: t.strong, class: 'hl-strong' },
  { tag: t.emphasis, class: 'hl-em' },
  { tag: t.link, class: 'hl-str' },
  { tag: t.monospace, class: 'hl-num' },
])

export const setup: Extension = [
  textBase,
  lineNumbers(),
  foldGutter({ openText: '⌄', closedText: '›' }),
  highlightActiveLineGutter(),
  highlightActiveLine(),
  highlightSpecialChars(),
  highlightSelectionMatches(),
  drawSelection(),
  dropCursor(),
  rectangularSelection(),
  indentOnInput(),
  bracketMatching(),
  closeBrackets(),
  autocompletion(),
  search({ top: true }),
  EditorState.phrases.of({ next: 'Next', previous: 'Previous', all: 'Select all', 'match case': 'Match case', regexp: 'Pattern', 'by word': 'Whole words', replace: 'Replace', 'replace all': 'Replace all' }),
  syntaxHighlighting(colours),
  // Escape, then Tab, moves the focus out: CodeMirror gives Tab back to the browser then.
  keymap.of([...closeBracketsKeymap, ...completionKeymap, ...searchKeymap, ...foldKeymap, ...defaultKeymap, indentWithTab]),
]
