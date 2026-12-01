/**
 * Materialize any oracledb Lob objects in a row to strings.
 * oracledb v6 thin driver returns CLOB/BLOB columns as Lob objects
 * instead of strings. This function replaces them with their string content.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

interface LobLike {
  getData(): Promise<string>;
}

function isLob(val: unknown): val is LobLike {
  return (
    val !== null &&
    typeof val === "object" &&
    typeof (val as any).getData === "function"
  );
}

export async function materializeClobs<T extends Record<string, any>>(
  row: T,
  clobFields: string[]
): Promise<T> {
  if (!row) return row;
  const result = { ...row } as Record<string, any>;
  for (const field of clobFields) {
    if (isLob(result[field])) {
      result[field] = await result[field].getData();
    }
  }
  return result as T;
}

export async function materializeClobsMany<T extends Record<string, any>>(
  rows: T[],
  clobFields: string[]
): Promise<T[]> {
  return Promise.all(rows.map((row) => materializeClobs(row, clobFields)));
}
