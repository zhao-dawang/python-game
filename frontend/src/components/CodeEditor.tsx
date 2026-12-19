import { useEffect, useRef } from "react";
import { EditorState, StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, keymap, lineNumbers } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab, selectAll } from "@codemirror/commands";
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
      backgroundColor: "#151e37",
      color: "#F4EFE6",
      height: "100%",
    },
    ".cm-content": {
      caretColor: "#E89B2D",
      padding: "10px 0",
    },
    ".cm-gutters": {
      backgroundColor: "#101831",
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

interface CodeEditorProps {
  value: string;
  onChange: (next: string) => void;
  activeLine: number | null;
}

export function CodeEditor({
  value,
  onChange,
  activeLine,
}: CodeEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);

  onChangeRef.current = onChange;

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
    const { from: pos, to } = view.state.selection.main;
    const line = view.state.doc.lineAt(pos);
    const beforeCursor = line.text.slice(0, pos - line.from);
    const indent = beforeCursor.match(/^\s*/)?.[0] ?? "";
    const needNewline = beforeCursor.trim().length > 0 && snippet.includes("(");
    const text = needNewline ? `\n${indent}${snippet}` : snippet;
    view.dispatch({
      changes: { from: pos, to, insert: text },
      selection: { anchor: pos + text.length },
    });
    view.focus();
  };

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="editor-strip">
        <span>Python 3</span>
        <button
          type="button"
          title="全选编辑器内的代码；Ctrl+A 在工作台用于运行"
          className="cursor-pointer underline underline-offset-4 hover:text-white"
          onClick={() => {
            const view = viewRef.current;
            if (!view) return;
            view.focus();
            selectAll(view);
          }}
        >
          全选代码
        </button>
        <span>{activeLine ? `正在执行第 ${activeLine} 行` : `共 ${value.split("\n").length} 行`}</span>
      </div>
      <div
        ref={containerRef}
        data-idle={value.trim().startsWith("#") && !value.trim().includes("\n")}
        className="editor-frame flex-1 min-h-[290px] sm:min-h-[320px] rounded-b-lg overflow-hidden border-2 border-[#1E242B] bg-[#232A36]"
      />

      {/* Mobile-only symbol keys (desktop users type freely with zero spoiler chips) */}
      <div className="mt-2 flex sm:hidden flex-wrap items-center gap-1.5">
        {["    ", "()", '""', ":", "{}", "[]"].map((sym) => (
          <button
            key={sym}
            type="button"
            onClick={() => insertSnippet(sym)}
            className="px-2.5 py-1 text-xs font-mono bg-[#EAE1CE] border border-[#1E242B]/50 rounded-md cursor-pointer"
          >
            {sym === "    " ? "⇥ 缩进" : sym}
          </button>
        ))}
      </div>
    </div>
  );
}
