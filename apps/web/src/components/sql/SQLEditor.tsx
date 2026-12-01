import CodeMirror from "@uiw/react-codemirror";
import { sql } from "@codemirror/lang-sql";
import { EditorView } from "@codemirror/view";

const darkTheme = EditorView.theme({
  "&": { backgroundColor: "var(--surface-paper)", color: "var(--ink-primary)" },
  ".cm-content": { caretColor: "var(--ink-dark)" },
  ".cm-cursor": { borderLeftColor: "var(--ink-dark)" },
  ".cm-activeLine": { backgroundColor: "var(--surface-hover)" },
  ".cm-activeLineGutter": { backgroundColor: "var(--surface-hover)" },
  ".cm-gutters": {
    backgroundColor: "var(--surface-raised)",
    color: "var(--ink-tertiary)",
    borderRight: "2px solid var(--sketch-border-divider)",
  },
  ".cm-selectionBackground": { backgroundColor: "rgba(0,0,0,0.1)" },
  ".cm-matchingBracket": { backgroundColor: "rgba(0,0,0,0.1)" },
  ".cm-scroller": { fontFamily: "var(--font-mono)", fontSize: "14px" },
});

interface SQLEditorProps {
  value: string;
  onChange: (value: string) => void;
  height?: string;
  onInsertFilters?: () => void;
}

export default function SQLEditor({ value, onChange, height = "400px", onInsertFilters }: SQLEditorProps) {
  const handleInsert = () => {
    const token = "/* DATAZEN_FILTERS */";
    if (value.includes(token) || value.includes("/* DATAX_FILTERS */")) return;
    const pos = value.trimEnd().length;
    const newVal = value.slice(0, pos) + "\n\n" + token + "\n" + value.slice(pos);
    onChange(newVal);
  };

  return (
    <div className="border-2 border-sketch-border-dark rounded-md overflow-hidden bg-surface-paper shadow-[4px_4px_0_var(--ink-dark)]">
      {onInsertFilters && (
        <div className="flex items-center justify-between px-4 py-2 bg-surface-raised border-b-2 border-sketch-border-dark">
          <span className="text-sm text-ink-tertiary font-mono font-bold uppercase tracking-wider">SQL Editor</span>
          <button
            onClick={handleInsert}
            className="btn btn-sketch btn-sm"
          >
            Insert DATAZEN_FILTERS
          </button>
        </div>
      )}
      <CodeMirror
        value={value}
        onChange={(val) => onChange(val)}
        height={height}
        extensions={[sql(), darkTheme]}
        basicSetup={{
          lineNumbers: true,
          highlightActiveLine: true,
          highlightActiveLineGutter: true,
          foldGutter: true,
          bracketMatching: true,
          autocompletion: true,
        }}
      />
    </div>
  );
}
