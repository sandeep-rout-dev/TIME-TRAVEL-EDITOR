import { ensureSyntaxTree } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import { expect, test } from 'vitest'
import { languageOf } from './languages.ts'

test.each([
  ['src/main.js', 'JavaScript'], ['a.test.TSX', 'TypeScript'], ['index.html', 'HTML'], ['x.css', 'CSS'], ['package.json', 'JSON'], ['README.md', 'Markdown'],
  ['tool.py', 'Python'], ['main.cpp', 'C++'], ['x.h', 'C++'], ['Main.java', 'Java'], ['notes.txt', 'Plain text'], ['Makefile', 'Plain text'], ['.gitignore', 'Plain text'],
])('%s is %s', (path, name) => {
  expect(languageOf(path).name).toBe(name)
})

test.each(['a.js', 'a.ts', 'a.jsx', 'a.html', 'a.css', 'a.json', 'a.md', 'a.py', 'a.cpp', 'a.java'])('%s can be read by its language', async (path) => {
  const state = EditorState.create({ doc: '{"a": 1}', extensions: await languageOf(path).load!() })
  expect(ensureSyntaxTree(state, 8, 1000)!.length).toBe(8)
})
