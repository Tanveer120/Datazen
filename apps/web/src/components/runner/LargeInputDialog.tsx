import { useState, useCallback, useRef } from "react";
import { toast } from "@/stores/useToastStore";
import { X, ClipboardPaste, CheckCircle, AlertTriangle } from "lucide-react";

interface LargeInputDialogProps {
  fieldKey: string;
  dataType: "TEXT" | "NUMBER" | "DATE";
  maxValues: number;
  onConfirm: (values: string[]) => void;
  onCancel: () => void;
}

export default function LargeInputDialog({
  fieldKey,
  dataType,
  maxValues,
  onConfirm,
  onCancel,
}: LargeInputDialogProps) {
  const [rawText, setRawText] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const parseValues = useCallback(
    (text: string) => {
      return text
        .split(/[\n\r;, \t]+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
    },
    []
  );

  const stats = parseValues(rawText);
  const validCount = stats.filter((v) => {
    if (dataType === "NUMBER") return !Number.isNaN(Number(v));
    if (dataType === "DATE") return !Number.isNaN(new Date(v).getTime());
    return true;
  }).length;
  const invalidCount = stats.length - validCount;

  const handleConfirm = () => {
    const values = parseValues(rawText);
    if (values.length === 0) {
      toast.error("No values provided");
      return;
    }
    if (values.length > maxValues) {
      toast.error(`Exceeds maximum of ${maxValues} values`);
      return;
    }
    onConfirm(values);
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      setRawText(text);
    } catch {
      // Clipboard API may fail — ignore
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 font-body animate-in fade-in duration-200">
      <div className="bg-surface-paper border-2 border-sketch-border-dark rounded-md shadow-[8px_8px_0_var(--ink-dark)] w-full max-w-lg mx-4 animate-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between px-6 py-4 border-b-2 border-sketch-border-dark bg-surface-raised">
          <div>
            <h3 className="text-xl font-bold font-heading text-ink-primary">
              Large Input
            </h3>
            <span className="text-sm font-mono font-bold text-ink-secondary mt-1 block">
              {fieldKey}
            </span>
          </div>
          <button
            onClick={onCancel}
            className="p-1 text-ink-secondary hover:text-ink-primary hover:bg-surface-hover rounded-md transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          <p className="text-sm font-bold text-ink-secondary">
            Paste or type values below. Separate by newlines, commas, or semicolons.
          </p>

          <div className="flex items-center gap-3">
            <button
              onClick={handlePaste}
              className="btn btn-sketch btn-sm"
            >
              <ClipboardPaste size={14} className="mr-1" /> Paste from Clipboard
            </button>
            <span className="text-xs font-mono font-bold text-ink-tertiary">
              {stats.length} values parsed
            </span>
          </div>

          <textarea
            ref={textareaRef}
            value={rawText}
            onChange={(e) => {
              setRawText(e.target.value);
            }}
            placeholder={
              dataType === "NUMBER"
                ? "12345\n67890\n..."
                : dataType === "DATE"
                ? "2024-01-15\n2024-02-20\n..."
                : "value1\nvalue2\n..."
            }
            rows={10}
            className="sketch-input w-full px-4 py-3 font-mono text-sm resize-none"
          />

          <div className="flex items-center gap-4 text-sm font-bold">
            <span className="flex items-center gap-1.5 text-status-success">
               <CheckCircle size={16} /> Valid: {validCount}
            </span>
            {invalidCount > 0 && (
              <span className="flex items-center gap-1.5 text-status-error">
                <AlertTriangle size={16} /> Invalid: {invalidCount}
              </span>
            )}
            <span className="text-ink-tertiary ml-auto font-mono text-xs">
              Max: {maxValues.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t-2 border-sketch-border-dark bg-surface-raised">
          <button
            onClick={onCancel}
            className="btn btn-secondary"
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={validCount === 0}
            className="btn btn-primary"
          >
            Use {validCount.toLocaleString()} Values
          </button>
        </div>
      </div>
    </div>
  );
}
