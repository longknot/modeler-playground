import { indentWithTab } from '@codemirror/commands';
import {
  HighlightStyle,
  StreamLanguage,
  indentUnit,
  syntaxHighlighting,
} from '@codemirror/language';
import { Compartment, EditorState } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { basicSetup } from 'codemirror';
import { type DslState, scanDslToken } from './dsl-tokens';

export function createSourceEditor(host: HTMLElement) {
  const editable = new Compartment();
  const listeners: Array<() => void> = [];
  const language = StreamLanguage.define<DslState>({
    startState: () => ({ block: false, depth: 0 }),
    token(stream, state) {
      const r = scanDslToken(stream.string, stream.pos, state);
      stream.pos = r.end;
      return r.style;
    },
    indent(state, text) {
      return Math.max(0, state.depth - (text.trimStart().startsWith('}') ? 1 : 0)) * 2;
    },
    languageData: {
      commentTokens: { line: '//', block: { open: '/*', close: '*/' } },
      indentOnInput: /^\s*\}/,
    },
  });
  const extensions = [
    basicSetup,
    syntaxHighlighting(
      HighlightStyle.define([
        { tag: tags.keyword, color: '#c792ea' },
        { tag: tags.comment, color: '#9aa7b8' },
        { tag: tags.string, color: '#c3e88d' },
        { tag: tags.number, color: '#f78c6c' },
        { tag: tags.variableName, color: '#82aaff' },
      ]),
    ),
    language,
    indentUnit.of('  '),
    editable.of([EditorState.readOnly.of(false), EditorView.editable.of(true)]),
    EditorView.contentAttributes.of({ 'aria-label': 'Model source', 'aria-multiline': 'true' }),
    // Keep Tab available for focus navigation. Standard Ctrl-]/[ commands indent.
    keymap.of([{ ...indentWithTab, key: 'Mod-]' }]),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) for (const fn of listeners) fn();
    }),
    EditorView.theme({
      '&': { height: '100%', backgroundColor: 'var(--bg)', color: 'var(--fg)' },
      '.cm-scroller': {
        overflow: 'auto',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
      },
      '.cm-gutters': {
        backgroundColor: 'var(--panel)',
        color: 'var(--muted)',
        borderRight: '1px solid var(--border)',
      },
      '.cm-content': { padding: '1rem 0' },
      '&.cm-focused': { outline: 'none' },
      '.cm-cursor': { borderLeftColor: 'var(--fg)' },
      '.cm-activeLine': { backgroundColor: '#80808018' },
      '.cm-activeLineGutter': { backgroundColor: '#80808028' },
    }),
  ];
  const view = new EditorView({ parent: host, state: EditorState.create({ extensions }) });
  Object.defineProperty(host, 'value', { get: () => view.state.doc.toString() });
  return {
    get value() {
      return view.state.doc.toString();
    },
    set value(value: string) {
      view.setState(EditorState.create({ doc: value, extensions }));
      view.scrollDOM.scrollTop = 0;
    },
    set disabled(value: boolean) {
      view.dispatch({
        effects: editable.reconfigure([
          EditorState.readOnly.of(value),
          EditorView.editable.of(!value),
        ]),
      });
    },
    onChange(fn: () => void) {
      listeners.push(fn);
    },
    destroy() {
      view.destroy();
    },
  };
}
