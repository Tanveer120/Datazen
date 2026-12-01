/**
 * Source Step — Select primary data source and configure joins
 */

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import {
  useVisualBuilderStore,
  type JoinSpec,
  type JoinCondition,
  type DataSourceColumn,
} from "@/stores/useVisualBuilderStore";
import { Plus, Trash2 } from "lucide-react";
import { useState, useEffect } from "react";

interface DataSource {
  sourceId: number;
  sourceName: string;
  displayName: string | null;
  oracleOwner: string;
  oracleName: string;
  objectType: string;
  isActive: boolean;
}

const JOIN_TYPES = ["INNER", "LEFT", "RIGHT", "FULL", "EQUAL"] as const;

export default function SourceStep() {
  const { sources, joins, addSource, removeSource, addJoin, removeJoin, fetchSourceColumns } =
    useVisualBuilderStore();

  const [showJoinForm, setShowJoinForm] = useState(false);
  const [joinType, setJoinType] = useState<JoinSpec["type"]>("INNER");
  const [leftSourceAlias, setLeftSourceAlias] = useState<string>("");
  const [rightSourceAlias, setRightSourceAlias] = useState<string>("");
  const [leftColumns, setLeftColumns] = useState<DataSourceColumn[]>([]);
  const [rightColumns, setRightColumns] = useState<DataSourceColumn[]>([]);
  const [joinConditions, setJoinConditions] = useState<JoinCondition[]>([{ left: "", right: "" }]);

  const { data: dataSources } = useQuery<{ sources: DataSource[] }>({
    queryKey: ["dataSources", "active"],
    queryFn: async () => {
      const res = await api.get("/api/data-sources?isActive=true&pageSize=100");
      return res.data;
    },
  });

  const availableSources = (dataSources?.sources ?? []).filter(
    (ds) => !sources.some((s) => s.sourceId === ds.sourceId)
  );

  useEffect(() => {
    if (leftSourceAlias) {
      const src = sources.find((s) => s.alias === leftSourceAlias);
      if (src) {
        fetchSourceColumns(src.sourceId).then(setLeftColumns);
      }
    } else {
      setLeftColumns([]);
    }
  }, [leftSourceAlias, sources, fetchSourceColumns]);

  useEffect(() => {
    if (rightSourceAlias) {
      const src = sources.find((s) => s.alias === rightSourceAlias);
      if (src) {
        fetchSourceColumns(src.sourceId).then(setRightColumns);
      }
    } else {
      setRightColumns([]);
    }
  }, [rightSourceAlias, sources, fetchSourceColumns]);


  const handleAddSource = (ds: DataSource) => {
    const alias = ds.oracleName.substring(0, 1).toLowerCase();
    // Check alias uniqueness
    const existing = sources.map((s) => s.alias);
    let finalAlias = alias;
    let i = 2;
    while (existing.includes(finalAlias)) {
      finalAlias = alias + i;
      i++;
    }
    addSource({
      alias: finalAlias,
      sourceId: ds.sourceId,
      oracleOwner: ds.oracleOwner,
      oracleName: ds.oracleName,
      label: ds.displayName ?? ds.oracleName,
    });
  };

  const handleAddJoin = () => {
    if (!leftSourceAlias || !rightSourceAlias) return;

    addJoin({
      type: joinType,
      sourceAlias: rightSourceAlias,
      on: joinConditions.filter((c) => c.left && c.right),
    });
    
    setShowJoinForm(false);
    setJoinType("INNER");
    setLeftSourceAlias("");
    setRightSourceAlias("");
    setJoinConditions([{ left: "", right: "" }]);
  };

  const canAddJoin = 
    leftSourceAlias && 
    rightSourceAlias && 
    leftSourceAlias !== rightSourceAlias &&
    joinConditions.length > 0 && 
    joinConditions.every(c => c.left && c.right);

  return (
    <div className="space-y-8 font-body">
      <div>
        <h3 className="text-xl font-bold font-heading mb-4 text-ink-primary">Selected Data Sources (Tables)</h3>
        {sources.length > 0 ? (
          <div className="space-y-3">
            {sources.map((src, idx) => (
              <div
                key={src.alias}
                className="flex items-center justify-between px-4 py-3 bg-surface-raised border-2 border-sketch-border-divider rounded-md"
              >
                <div className="flex items-center gap-3">
                  <span className="sketch-tag font-mono text-md">
                    {src.alias}
                  </span>
                  <span className="text-md font-bold text-ink-primary">
                    {src.label ?? src.oracleName}
                  </span>
                  <span className="text-sm text-ink-tertiary font-mono ml-2">
                    {src.oracleOwner}.{src.oracleName}
                  </span>
                  {idx === 0 && (
                    <span className="px-2 py-0.5 bg-status-success-bg border-2 border-[rgba(46,139,87,0.25)] text-status-success text-xs font-bold rounded-md ml-2">
                      Primary (FROM)
                    </span>
                  )}
                  {idx > 0 && !joins.some(j => j.sourceAlias === src.alias) && (
                     <span className="px-2 py-0.5 bg-status-warning-bg border-2 border-[rgba(204,132,0,0.25)] text-status-warning text-xs font-bold rounded-md ml-2">
                     Not Joined
                   </span>
                  )}
                </div>
                <button
                  onClick={() => removeSource(src.alias)}
                  className="p-1.5 text-ink-tertiary hover:text-status-error transition-colors"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-md text-ink-tertiary mb-3 font-bold border-2 border-sketch-border-dashed p-4 rounded-md text-center bg-surface-paper">No tables selected. Add your primary table below.</p>
        )}

        {availableSources.length > 0 && (
          <div className="mt-4">
            <select
              className="sketch-select w-full font-bold"
              value=""
              onChange={(e) => {
                const ds = availableSources.find((s) => s.sourceId === Number(e.target.value));
                if (ds) handleAddSource(ds);
              }}
            >
              <option value="">+ Add data source table...</option>
              {availableSources.map((ds) => (
                <option key={ds.sourceId} value={ds.sourceId}>
                  {ds.displayName ?? ds.oracleName} ({ds.oracleOwner}.{ds.oracleName})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Joins */}
      <div>
        <div className="flex items-center justify-between mb-4 border-t-2 border-sketch-border-divider pt-6">
          <h3 className="text-xl font-bold font-heading text-ink-primary">Joins</h3>
          {sources.length > 1 && (
            <button
              onClick={() => setShowJoinForm(!showJoinForm)}
              className="btn btn-sketch btn-sm"
            >
              <Plus size={14} className="mr-1" /> Configure Join
            </button>
          )}
        </div>

        {joins.length > 0 && (
          <div className="space-y-3 mb-4">
            {joins.map((join, idx) => {
              const rightSrc = sources.find((s) => s.alias === join.sourceAlias);
              // Infer the left source from the first condition if possible
              
              return (
                <div
                  key={idx}
                  className="flex items-center justify-between px-4 py-3 bg-surface-raised border-2 border-sketch-border-divider rounded-md"
                >
                  <div className="flex flex-wrap items-center gap-3 text-md">
                    <span className="px-2 py-0.5 bg-surface-paper border-2 border-ink-dark text-ink-dark rounded-md text-xs font-mono font-bold uppercase">
                      {join.type}
                    </span>
                    <span className="font-mono text-sm text-ink-secondary font-bold">
                      {rightSrc?.oracleOwner}.{rightSrc?.oracleName}
                    </span>
                    <span className="text-ink-tertiary text-xs uppercase font-bold">AS</span>
                    <span className="font-mono text-sm font-bold text-ink-primary">{join.sourceAlias}</span>
                    <span className="text-ink-tertiary text-xs uppercase font-bold">ON</span>
                    <span className="font-mono text-xs text-ink-secondary font-bold">
                      {join.on.map((c) => `${c.left} = ${c.right}`).join(" AND ")}
                    </span>
                  </div>
                  <button
                    onClick={() => removeJoin(idx)}
                    className="p-1.5 text-ink-tertiary hover:text-status-error transition-colors"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {showJoinForm && (
          <div className="p-4 bg-surface-raised border-2 border-sketch-border-divider rounded-md space-y-4">
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-bold text-ink-secondary mb-1.5">Left Table</label>
                <select
                  value={leftSourceAlias}
                  onChange={(e) => {
                    setLeftSourceAlias(e.target.value);
                    setJoinConditions([{ left: "", right: "" }]); // Reset conditions on table change
                  }}
                  className="sketch-select w-full"
                >
                  <option value="">Select table...</option>
                  {sources.map((src) => (
                    <option key={`left_${src.alias}`} value={src.alias}>
                      {src.label ?? src.oracleName} ({src.alias})
                    </option>
                  ))}
                </select>
              </div>
              
              <div>
                <label className="block text-sm font-bold text-ink-secondary mb-1.5">Join Type</label>
                <select
                  value={joinType}
                  onChange={(e) => setJoinType(e.target.value as JoinSpec["type"])}
                  className="sketch-select w-full"
                >
                  {JOIN_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-bold text-ink-secondary mb-1.5">Right Table (To Join)</label>
                <select
                  value={rightSourceAlias}
                  onChange={(e) => {
                    setRightSourceAlias(e.target.value);
                    setJoinConditions([{ left: "", right: "" }]);
                  }}
                  className="sketch-select w-full"
                >
                  <option value="">Select table...</option>
                  {sources.filter(s => s.alias !== leftSourceAlias).map((src) => (
                    <option key={`right_${src.alias}`} value={src.alias}>
                      {src.label ?? src.oracleName} ({src.alias})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {leftSourceAlias && rightSourceAlias && (
              <div>
                <label className="block text-sm font-bold text-ink-secondary mb-1.5">Join Conditions</label>
                {joinConditions.map((cond, ci) => (
                  <div key={ci} className="flex items-center gap-3 mb-2">
                    <select
                      value={cond.left}
                      onChange={(e) => {
                        const newConds = [...joinConditions];
                        newConds[ci] = { left: e.target.value, right: joinConditions[ci]?.right ?? "" };
                        setJoinConditions(newConds);
                      }}
                      className="sketch-select flex-1 font-mono text-xs"
                    >
                      <option value="">Select column...</option>
                      {leftColumns.map(col => (
                        <option key={`l_${col.columnName}`} value={`${leftSourceAlias}.${col.columnName}`}>
                          {leftSourceAlias}.{col.columnName}
                        </option>
                      ))}
                    </select>

                    <span className="text-ink-tertiary font-bold text-lg">=</span>

                    <select
                      value={cond.right}
                      onChange={(e) => {
                        const newConds = [...joinConditions];
                        newConds[ci] = { left: joinConditions[ci]?.left ?? "", right: e.target.value };
                        setJoinConditions(newConds);
                      }}
                      className="sketch-select flex-1 font-mono text-xs"
                    >
                      <option value="">Select column...</option>
                      {rightColumns.map(col => (
                        <option key={`r_${col.columnName}`} value={`${rightSourceAlias}.${col.columnName}`}>
                          {rightSourceAlias}.{col.columnName}
                        </option>
                      ))}
                    </select>

                    {joinConditions.length > 1 && (
                      <button
                        onClick={() => setJoinConditions(joinConditions.filter((_, i) => i !== ci))}
                        className="p-1 text-ink-tertiary hover:text-status-error"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                ))}
                <button
                  onClick={() => setJoinConditions([...joinConditions, { left: "", right: "" }])}
                  className="text-sm font-bold text-ink-secondary hover:text-ink-primary hover:underline mt-2 inline-block"
                >
                  + Add condition
                </button>
              </div>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => {
                  setShowJoinForm(false);
                  setLeftSourceAlias("");
                  setRightSourceAlias("");
                  setJoinConditions([{ left: "", right: "" }]);
                }}
                className="btn btn-secondary"
              >
                Cancel
              </button>
              <button
                onClick={handleAddJoin}
                disabled={!canAddJoin}
                className="btn btn-primary"
              >
                Add Join
              </button>
            </div>
          </div>
        )}

        {joins.length === 0 && !showJoinForm && (
          <p className="text-md text-ink-tertiary font-bold border-2 border-sketch-border-dashed p-4 rounded-md text-center bg-surface-paper">
            {sources.length <= 1
              ? "Add at least two tables to configure joins."
              : "No joins configured. Some selected tables are unconnected!"}
          </p>
        )}
      </div>
    </div>
  );
}
