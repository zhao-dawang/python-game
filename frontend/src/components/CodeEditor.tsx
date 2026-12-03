import { useEffect, useRef } from "react";
import { EditorState, Prec, StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, keymap, lineNumbers } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { python } from "@codemirror/lang-python";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";

const setActiveLineEffect = StateEffect.define<number | null>();

const activeLineField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(deco, tr) {
    for (const e of tr.effects) {
      if (e.is(setActiveLineEffect)) {
        if (e.value == null || e.value < 1 || e.value > tr.state.doc.lines) {
          return Decoration.none;
        }
        const line = tr.state.doc.line(e.value);
        return Decoration.set([
          Decoration.line({ class: "cm-active-exec-line" }).range(line.from),
        ]);
      }
    }
    return deco.map(tr.changes);
  },
  provide: (f) => EditorView.decorations.from(f),
});

const workshopHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: "#F6B951", fontWeight: "600" },
  { tag: tags.string, color: "#7CE5C5" },
  { tag: tags.number, color: "#F79A7B" },
  { tag: tags.comment, color: "#8291A6", fontStyle: "italic" },
  { tag: tags.function(tags.variableName), color: "#80C8FF" },
  { tag: tags.variableName, color: "#F4EFE6" },
  { tag: tags.operator, color: "#E89B2D" },
  { tag: tags.bool, color: "#F79A7B" },
]);

const workshopTheme = EditorView.theme(
  {
    "&": {
      backgroundColor: "#232A36",
      color: "#F4EFE6",
      height: "100%",
    },
    ".cm-content": {
      caretColor: "#E89B2D",
      padding: "10px 0",
    },
    ".cm-gutters": {
      backgroundColor: "#1B212B",
      color: "#7E8B9E",
      borderRight: "1px solid #323C4D",
    },
    ".cm-activeLine": {
      backgroundColor: "rgba(255, 255, 255, 0.04)",
    },
    ".cm-cursor": {
      borderLeftColor: "#E89B2D",
      borderLeftWidth: "2px",
    },
  },
  { dark: true }
);

import type { CommandCard } from "../types/game";

interface CodeEditorProps {
  value: string;
  onChange: (next: string) => void;
  activeLine: number | null;
  onRunShortcut: () => void;
  quickSnippets: string[];
  commandCards?: CommandCard[];
}

export function CodeEditor({
  value,
  onChange,
  activeLine,
  onRunShortcut,
  quickSnippets,
  commandCards,
}: CodeEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const onRunRef = useRef(onRunShortcut);

  onChangeRef.current = onChange;
  onRunRef.current = onRunShortcut;

  useEffect(() => {
    const parent = containerRef.current;
    if (!parent) return;

    const state = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        history(),
        python(),
        syntaxHighlighting(workshopHighlight),
        workshopTheme,
        activeLineField,
        Prec.highest(
          keymap.of([
            {
              key: "Alt-a",
              run: () => {
                onRunRef.current();
                return true;
              },
            },
          ])
        ),
        keymap.of([
          indentWithTab,
          ...defaultKeymap,
          ...historyKeymap,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Mount once; external value updates are synced cleanly below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ effects: setActiveLineEffect.of(activeLine) });
  }, [activeLine]);

  const insertSnippet = (snippet: string) => {
    const view = viewRef.current;
    if (!view) {
      onChange(value ? `${value}\n${snippet}` : snippet);
      return;
    }
    const pos = view.state.selection.main.head;
    const line = view.state.doc.lineAt(pos);
    const beforeCursor = line.text.slice(0, pos - line.from);
    const indent = beforeCursor.match(/^\s*/)?.[0] ?? "";
    const needNewline = beforeCursor.trim().length > 0 && snippet.includes("(");
    const text = needNewline ? `\n${indent}${snippet}` : snippet;
    view.dispatch({
      changes: { from: pos, to: pos, insert: text },
      selection: { anchor: pos + text.length },
    });
    view.focus();
  };

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div
        ref={containerRef}
        className="flex-1 min-h-[280px] sm:min-h-[300px] rounded-lg overflow-hidden border-2 border-[#1E242B] bg-[#232A36]"
      />

      {/* Bilingual Command Chips (Python syntax + plain Chinese meaning) */}
      <div className="mt-3 space-y-1.5">
        <div className="text-xs font-bold text-[#555E6B]">
          本关可用指令（点击直接插入代码，不用死记拼写）：
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(commandCards && commandCards.length > 0
            ? commandCards
            : quickSnippets.map((s) => ({ code: s, zh: "" }))
          ).map((item) => (
            <button
              key={item.code}
              type="button"
              onClick={() => insertSnippet(item.code)}
              className="px-2.5 py-1.5 text-[13px] bg-[#FFFDF8] hover:bg-[#FDECC8] border-2 border-[#1E242B] rounded-lg cursor-pointer transition-colors flex items-center gap-1.5 shadow-[1px_1px_0_#1E242B]"
            >
              <span className="font-mono font-bold text-[#1E242B]">{item.code}</span>
              {item.zh && (
                <span className="text-xs text-[#4B5460] border-l border-[#1E242B]/25 pl-1.5">
                  {item.zh}
                </span>
              )}
            </button>
          ))}
          <button
            type="button"
            onClick={() => insertSnippet("    ")}
            className="px-2.5 py-1.5 text-xs font-mono bg-[#EAE1CE] hover:bg-[#DFD2B8] border border-[#1E242B]/50 rounded-lg cursor-pointer sm:hidden"
          >
            ⇥ 缩进 4 格
          </button>
        </div>
      </div>
    </div>
  );
}
