import { useRunnerStore, type ReportFilterField } from "@/stores/useRunnerStore";

interface FilterCondition {
  type: "condition";
  fieldKey: string;
  operator: string;
  value?: unknown;
  value2?: unknown;
}

interface FilterGroup {
  type: "group";
  logic: "AND" | "OR";
  children: (FilterCondition | FilterGroup)[];
}

type FilterNode = FilterCondition | FilterGroup;

const OPERATORS_BY_TYPE: Record<string, string[]> = {
  TEXT: ["EQ", "NE", "LIKE", "NOT_LIKE", "IN", "NOT_IN", "IS_NULL", "IS_NOT_NULL", "STARTS_WITH", "ENDS_WITH"],
  NUMBER: ["EQ", "NE", "LT", "GT", "LE", "GE", "IN", "NOT_IN", "IS_NULL", "IS_NOT_NULL", "BETWEEN"],
  DATE: ["EQ", "NE", "LT", "GT", "LE", "GE", "BETWEEN", "IS_NULL", "IS_NOT_NULL"],
  TIMESTAMP: ["EQ", "NE", "LT", "GT", "LE", "GE", "BETWEEN", "IS_NULL", "IS_NOT_NULL"],
  CLOB: ["EQ", "NE", "LIKE", "NOT_LIKE", "IS_NULL", "IS_NOT_NULL"],
};

const DEFAULT_OPS = ["EQ", "NE", "LIKE", "NOT_LIKE", "IN", "NOT_IN", "IS_NULL", "IS_NOT_NULL"];

function getOperatorsForField(field: ReportFilterField): string[] {
  return OPERATORS_BY_TYPE[field.dataxDataType] ?? DEFAULT_OPS;
}

const OPERATOR_LABELS: Record<string, string> = {
  EQ: "Equals",
  NE: "Not equals",
  LT: "Less than",
  GT: "Greater than",
  LE: "≤ Less or equal",
  GE: "≥ Greater or equal",
  LIKE: "Contains",
  NOT_LIKE: "Not contains",
  IN: "Is one of",
  NOT_IN: "Is not one of",
  IS_NULL: "Is empty",
  IS_NOT_NULL: "Is not empty",
  BETWEEN: "Between",
  STARTS_WITH: "Starts with",
  ENDS_WITH: "Ends with",
};

function isNullaryOperator(op: string): boolean {
  return op === "IS_NULL" || op === "IS_NOT_NULL";
}

function isBinaryOperator(op: string): boolean {
  return op === "BETWEEN";
}

function isConditionNode(node: FilterNode): node is FilterCondition {
  return node.type === "condition";
}

function createDefaultCondition(filterFields: ReportFilterField[]): FilterCondition {
  const first = filterFields[0];
  return {
    type: "condition",
    fieldKey: first?.fieldKey ?? "",
    operator: "EQ",
    value: undefined,
  };
}

function createDefaultGroup(filterFields: ReportFilterField[]): FilterGroup {
  return {
    type: "group",
    logic: "AND",
    children: [createDefaultCondition(filterFields)],
  };
}

interface FilterNodeProps {
  node: FilterNode;
  filterFields: ReportFilterField[];
  path: number[];
  onUpdate: (path: number[], updater: (node: FilterNode) => FilterNode) => void;
  onRemove: (path: number[]) => void;
  isRoot?: boolean;
  onLargeInput?: (fieldKey: string, dataType: "TEXT" | "NUMBER" | "DATE") => void;
}

function FilterConditionRow({ node, filterFields, path, onUpdate, onRemove, onLargeInput }: FilterNodeProps) {
  if (!isConditionNode(node)) return null;
  const field = filterFields.find((f) => f.fieldKey === node.fieldKey);
  const ops = field ? getOperatorsForField(field) : [];
  const isLargeInputCandidate = field?.isLargeInputEnabled && (node.operator === "IN" || node.operator === "NOT_IN");

  return (
    <div className="flex items-center gap-2 font-body">
      {/* Field selector */}
      <select
        value={node.fieldKey}
        onChange={(e) => {
          const newField = filterFields.find((f) => f.fieldKey === e.target.value);
          const newOps = newField ? getOperatorsForField(newField) : [];
          onUpdate(path, () => ({
            type: "condition",
            fieldKey: e.target.value,
            operator: newOps[0] ?? "EQ",
            value: undefined,
          }));
        }}
        className="sketch-select px-3 py-1.5 text-sm font-bold max-w-[200px]"
      >
        {filterFields.map((f) => (
          <option key={f.fieldKey} value={f.fieldKey}>
            {f.displayLabel}
          </option>
        ))}
      </select>

      {/* Operator selector */}
      <select
        value={node.operator}
        onChange={(e) => {
          onUpdate(path, (n) => {
            const cond = n as FilterCondition;
            return { ...cond, operator: e.target.value, value2: undefined };
          });
        }}
        className="sketch-select px-3 py-1.5 text-sm font-bold w-40"
      >
        {ops.map((op) => (
          <option key={op} value={op}>
            {OPERATOR_LABELS[op] ?? op}
          </option>
        ))}
      </select>

      {/* Value inputs */}
      {!isNullaryOperator(node.operator) && (
        <>
          <input
            type={field?.dataxDataType === "NUMBER" ? "number" : field?.dataxDataType === "DATE" ? "date" : "text"}
            value={String(node.value ?? "")}
            onChange={(e) => {
              onUpdate(path, (n) => ({ ...n as FilterCondition, value: e.target.value || undefined }));
            }}
            placeholder="Value"
            className="sketch-input px-3 py-1.5 text-sm font-bold flex-1 min-w-0"
          />
          {isBinaryOperator(node.operator) && (
            <input
              type={field?.dataxDataType === "NUMBER" ? "number" : field?.dataxDataType === "DATE" ? "date" : "text"}
              value={String(node.value2 ?? "")}
              onChange={(e) => {
                onUpdate(path, (n) => ({ ...n as FilterCondition, value2: e.target.value || undefined }));
              }}
              placeholder="And"
              className="sketch-input px-3 py-1.5 text-sm font-bold flex-1 min-w-0"
            />
          )}
        </>
      )}

      {/* Remove button */}
      <button
        onClick={() => onRemove(path)}
        className="btn btn-secondary px-2"
        title="Remove"
      >
        x
      </button>

      {/* Large input button */}
      {isLargeInputCandidate && onLargeInput && field && (
        <button
          onClick={() => onLargeInput(field.fieldKey, field.dataxDataType as "TEXT" | "NUMBER" | "DATE")}
          className="btn btn-sketch btn-sm"
          title="Paste or upload a large list of values"
        >
          + List
        </button>
      )}
    </div>
  );
}

function FilterGroupNode({ node, filterFields, path, onUpdate, onRemove, isRoot, onLargeInput }: FilterNodeProps) {
  if (isConditionNode(node)) {
    return (
      <FilterConditionRow
        node={node}
        filterFields={filterFields}
        path={path}
        onUpdate={onUpdate}
        onRemove={onRemove}
        onLargeInput={onLargeInput}
      />
    );
  }

  return (
    <div className={`border-2 border-sketch-border-divider rounded-md p-4 space-y-3 font-body ${isRoot ? "" : "bg-surface-raised"}`}>
      <div className="flex items-center gap-3 mb-3">
        {/* Logic toggle */}
        <select
          value={node.logic}
          onChange={(e) => {
            onUpdate(path, (n) => ({ ...n as FilterGroup, logic: e.target.value as "AND" | "OR" }));
          }}
          className="sketch-select font-mono text-sm font-bold w-20"
        >
          <option value="AND">AND</option>
          <option value="OR">OR</option>
        </select>

        {/* Add condition */}
        <button
          onClick={() => {
            onUpdate(path, (n) => {
              const group = n as FilterGroup;
              return {
                ...group,
                children: [...group.children, createDefaultCondition(filterFields)],
              };
            });
          }}
          className="text-sm font-bold text-ink-dark hover:underline"
        >
          + Condition
        </button>

        {/* Add group */}
        <button
          onClick={() => {
            onUpdate(path, (n) => {
              const group = n as FilterGroup;
              return {
                ...group,
                children: [...group.children, createDefaultGroup(filterFields)],
              };
            });
          }}
          className="text-sm font-bold text-ink-dark hover:underline"
        >
          + Group
        </button>

        {/* Remove group (if not root) */}
        {!isRoot && (
          <button
            onClick={() => onRemove(path)}
            className="text-sm font-bold text-status-error hover:underline ml-auto"
          >
            Remove group
          </button>
        )}
      </div>

      <div className="space-y-2 pl-4 border-l-2 border-sketch-border-light">
        {node.children.map((child, idx) => (
          <FilterGroupNode
            key={idx}
            node={child}
            filterFields={filterFields}
            path={[...path, idx]}
            onUpdate={onUpdate}
            onRemove={onRemove}
            onLargeInput={onLargeInput}
          />
        ))}
      </div>
    </div>
  );
}

interface FilterBuilderProps {
  onLargeInput?: (fieldKey: string, dataType: "TEXT" | "NUMBER" | "DATE") => void;
}

export default function FilterBuilder({ onLargeInput }: FilterBuilderProps) {
  const definition = useRunnerStore((s) => s.definition);
  const filterTree = useRunnerStore((s) => s.filterTree);
  const setFilterTree = useRunnerStore((s) => s.setFilterTree);

  if (!definition || definition.filterFields.length === 0) {
    return null;
  }

  const filterFields = definition.filterFields;

  const updateNode = (path: number[], updater: (node: FilterNode) => FilterNode) => {
    if (path.length === 0) return;

    const clone = JSON.parse(JSON.stringify(filterTree)) as FilterNode;
    let current: FilterNode = clone;

    for (let i = 0; i < path.length - 1; i++) {
      if (current.type !== "group") return;
      current = current.children[path[i]!]!;
    }

    const parent = current as FilterGroup;
    const lastIdx = path[path.length - 1]!;
    parent.children[lastIdx] = updater(parent.children[lastIdx]!);

    setFilterTree(clone);
  };

  const removeNode = (path: number[]) => {
    if (path.length === 0) return;

    const clone = JSON.parse(JSON.stringify(filterTree)) as FilterNode;
    let current: FilterNode = clone;

    for (let i = 0; i < path.length - 1; i++) {
      if (current.type !== "group") return;
      current = current.children[path[i]!]!;
    }

    const parent = current as FilterGroup;
    const lastIdx = path[path.length - 1]!;
    parent.children.splice(lastIdx, 1);

    // If single child left, collapse; if empty, clear
    if (parent.children.length === 0) {
      setFilterTree(null);
    } else if (parent.children.length === 1 && path.length > 1) {
      // Replace parent with single child
      const grandparent = findParent(clone, path.slice(0, -1));
      if (grandparent && grandparent.type === "group") {
        const idx = path[path.length - 2]!;
        grandparent.children[idx] = parent.children[0]!;
      }
      setFilterTree(clone);
    } else {
      setFilterTree(clone);
    }
  };

  const findParent = (root: FilterNode, path: number[]): FilterGroup | null => {
    let current: FilterNode = root;
    for (let i = 0; i < path.length - 1; i++) {
      if (current.type !== "group") return null;
      current = current.children[path[i]!]!;
    }
    return current as FilterGroup;
  };

  const currentTree: FilterNode = filterTree ?? { type: "group", logic: "AND", children: [] };

  return (
    <div className="space-y-4 font-body">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-ink-secondary uppercase tracking-wider font-mono">Filters</h3>
        <div className="flex items-center gap-3">
          {filterTree && (
            <button
              onClick={() => setFilterTree(null)}
              className="text-xs font-bold text-status-error hover:underline"
            >
              Clear all
            </button>
          )}
          {!filterTree && (
            <button
              onClick={() => setFilterTree(createDefaultGroup(filterFields))}
              className="text-sm font-bold text-ink-dark hover:underline"
            >
              + Add filter
            </button>
          )}
        </div>
      </div>

      {filterTree && (
        <FilterGroupNode
          node={currentTree}
          filterFields={filterFields}
          path={[]}
          onUpdate={updateNode}
          onRemove={removeNode}
          isRoot
          onLargeInput={onLargeInput}
        />
      )}
    </div>
  );
}
