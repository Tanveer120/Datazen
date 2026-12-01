import { describe, it, expect } from "vitest";
import {
  validateVisualDef,
  crossValidate,
  type VisualDefinition,
} from "../../apps/api/src/domain/visual/schema.js";
import { buildVisualQuery, buildVisualPreview } from "../../apps/api/src/domain/visual/queryBuilder.js";

// ---------- Helpers ----------

function makeValidDef(overrides: Partial<VisualDefinition> = {}): VisualDefinition {
  return {
    sources: [
      { alias: "e", sourceId: 1, oracleOwner: "HR", oracleName: "EMPLOYEES" },
    ],
    joins: [],
    columns: [
      {
        sourceAlias: "e",
        columnName: "EMPLOYEE_ID",
        resultAlias: "EMP_ID",
        displayLabel: "Employee ID",
        dataxDataType: "NUMBER",
        isSelectable: true,
        isDefaultOutput: true,
        isSortable: true,
        isSensitive: false,
        displayOrder: 1,
      },
      {
        sourceAlias: "e",
        columnName: "FIRST_NAME",
        resultAlias: "FIRST_NAME",
        displayLabel: "First Name",
        dataxDataType: "TEXT",
        isSelectable: true,
        isDefaultOutput: true,
        isSortable: true,
        isSensitive: false,
        displayOrder: 2,
      },
    ],
    filterFields: [
      {
        sourceAlias: "e",
        columnName: "STATUS",
        fieldKey: "STATUS",
        displayLabel: "Status",
        dataxDataType: "TEXT",
        isCaseInsensitive: true,
        operators: ["EQ", "LIKE"],
        displayOrder: 1,
      },
    ],
    parameters: [],
    defaultSort: [{ resultAlias: "EMP_ID", direction: "ASC" }],
    ...overrides,
  };
}

// ---------- Schema validation ----------

describe("visual definition schema", () => {
  it("accepts a valid definition", () => {
    const def = makeValidDef();
    const result = validateVisualDef(def);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("rejects empty sources", () => {
    const result = validateVisualDef({ ...makeValidDef(), sources: [] });
    expect(result.valid).toBe(false);
    expect(result.errors[0]?.message).toContain("At least one data source");
  });

  it("rejects empty columns", () => {
    const result = validateVisualDef({ ...makeValidDef(), columns: [] });
    expect(result.valid).toBe(false);
    expect(result.errors[0]?.message).toContain("At least one column");
  });

  it("rejects invalid alias format", () => {
    const result = validateVisualDef({
      ...makeValidDef(),
      sources: [{ alias: "123invalid", sourceId: 1, oracleOwner: "HR", oracleName: "EMP" }],
    });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.message.includes("identifier"))).toBe(true);
  });

  it("rejects duplicate result aliases", () => {
    const result = validateVisualDef({
      ...makeValidDef(),
      columns: [
        { ...makeValidDef().columns[0], resultAlias: "X" },
        { ...makeValidDef().columns[1], resultAlias: "X" },
      ],
    });
    expect(result.valid).toBe(true); // Schema allows it
    const cross = crossValidate(result.definition!);
    expect(cross.some((e) => e.message.includes("Duplicate result alias"))).toBe(true);
  });
});

// ---------- Cross-validation ----------

describe("cross-validation", () => {
  it("rejects column with unknown source alias", () => {
    const def = makeValidDef({
      columns: [
        { ...makeValidDef().columns[0], sourceAlias: "Z" },
      ],
    });
    const result = validateVisualDef(def);
    expect(result.valid).toBe(true);
    const cross = crossValidate(result.definition!);
    expect(cross.some((e) => e.message.includes('Unknown source alias "Z"'))).toBe(true);
  });

  it("rejects join with unknown source alias", () => {
    const def = makeValidDef({
      sources: [
        { alias: "e", sourceId: 1, oracleOwner: "HR", oracleName: "EMPLOYEES" },
        { alias: "d", sourceId: 2, oracleOwner: "HR", oracleName: "DEPARTMENTS" },
      ],
      joins: [
        {
          type: "INNER",
          sourceAlias: "X",
          on: [{ left: "e.DEPT_ID", right: "d.DEPT_ID" }],
        },
      ],
    });
    const result = validateVisualDef(def);
    expect(result.valid).toBe(true);
    const cross = crossValidate(result.definition!);
    expect(cross.some((e) => e.message.includes('Unknown source alias "X"'))).toBe(true);
  });

  it("rejects join condition referencing unknown alias", () => {
    const def = makeValidDef({
      sources: [
        { alias: "e", sourceId: 1, oracleOwner: "HR", oracleName: "EMPLOYEES" },
        { alias: "d", sourceId: 2, oracleOwner: "HR", oracleName: "DEPARTMENTS" },
      ],
      joins: [
        {
          type: "INNER",
          sourceAlias: "d",
          on: [{ left: "e.DEPT_ID", right: "z.DEPT_ID" }],
        },
      ],
    });
    const result = validateVisualDef(def);
    expect(result.valid).toBe(true);
    const cross = crossValidate(result.definition!);
    expect(cross.some((e) => e.message.includes('Unknown source alias "z"'))).toBe(true);
  });

  it("passes with valid cross-references", () => {
    const def = makeValidDef({
      sources: [
        { alias: "e", sourceId: 1, oracleOwner: "HR", oracleName: "EMPLOYEES" },
        { alias: "d", sourceId: 2, oracleOwner: "HR", oracleName: "DEPARTMENTS" },
      ],
      joins: [
        {
          type: "INNER",
          sourceAlias: "d",
          on: [{ left: "e.DEPT_ID", right: "d.DEPT_ID" }],
        },
      ],
      columns: [
        { ...makeValidDef().columns[0], sourceAlias: "e" },
        { ...makeValidDef().columns[1], sourceAlias: "d", columnName: "DEPT_NAME", resultAlias: "DEPT_NAME", displayLabel: "Dept Name" },
      ],
    });
    const result = validateVisualDef(def);
    expect(result.valid).toBe(true);
    const cross = crossValidate(result.definition!);
    expect(cross).toHaveLength(0);
  });
});

// ---------- Query builder snapshot ----------

describe("visual query builder", () => {
  it("generates correct SQL for a single source", () => {
    const def = makeValidDef();
    const result = buildVisualQuery(def);

    expect(result.sql).toContain('SELECT');
    expect(result.sql).toContain('"EMP_ID"');
    expect(result.sql).toContain('"FIRST_NAME"');
    expect(result.sql).toContain('FROM "HR"."EMPLOYEES" "E"');
    expect(result.sql).toContain('WHERE 1 = 1');
    expect(result.sql).toContain('DATAZEN_FILTERS');
    expect(result.sql).toContain('ORDER BY "EMP_ID" ASC');
  });

  it("generates correct SQL with joins", () => {
    const def = makeValidDef({
      sources: [
        { alias: "e", sourceId: 1, oracleOwner: "HR", oracleName: "EMPLOYEES" },
        { alias: "d", sourceId: 2, oracleOwner: "HR", oracleName: "DEPARTMENTS" },
      ],
      joins: [
        {
          type: "INNER",
          sourceAlias: "d",
          on: [{ left: "e.DEPT_ID", right: "d.DEPT_ID" }],
        },
      ],
      columns: [
        { ...makeValidDef().columns[0], sourceAlias: "e" },
        { ...makeValidDef().columns[1], sourceAlias: "d", columnName: "DEPT_NAME", resultAlias: "DEPT_NAME", displayLabel: "Dept Name" },
      ],
    });
    const result = buildVisualQuery(def);

    expect(result.sql).toContain('INNER JOIN "HR"."DEPARTMENTS" "D" ON "E"."DEPT_ID" = "D"."DEPT_ID"');
    expect(result.sql).toContain('"DEPT_NAME"');
  });

  it("generates correct column metadata", () => {
    const def = makeValidDef();
    const result = buildVisualQuery(def);

    expect(result.columns).toHaveLength(2);
    expect(result.columns[0].columnKey).toBe("emp_id");
    expect(result.columns[0].sourceExpression).toBe('"E"."EMPLOYEE_ID"');
    expect(result.columns[0].dataxDataType).toBe("NUMBER");
  });

  it("generates correct filter field metadata with case-insensitive expression", () => {
    const def = makeValidDef();
    const result = buildVisualQuery(def);

    expect(result.filterFields).toHaveLength(1);
    expect(result.filterFields[0].expression).toBe('UPPER("E"."STATUS")');
    expect(result.filterFields[0].isCaseInsensitive).toBe(true);
  });

  it("generates non-case-insensitive expression when isCaseInsensitive is false", () => {
    const def = makeValidDef({
      filterFields: [
        {
          sourceAlias: "e",
          columnName: "STATUS",
          fieldKey: "STATUS",
          displayLabel: "Status",
          dataxDataType: "TEXT",
          isCaseInsensitive: false,
          operators: ["EQ"],
          displayOrder: 1,
        },
      ],
    });
    const result = buildVisualQuery(def);
    expect(result.filterFields[0].expression).toBe('"E"."STATUS"');
  });

  it("generates correct parameter metadata", () => {
    const def = makeValidDef({
      parameters: [
        {
          paramName: "P_DEPT_ID",
          displayLabel: "Department",
          dataxDataType: "NUMBER",
          isRequired: true,
          isMultiValue: false,
          defaultValue: "10",
          uiControl: "NUMBER",
          isSensitive: false,
          displayOrder: 1,
        },
      ],
    });
    const result = buildVisualQuery(def);
    expect(result.parameters).toHaveLength(1);
    expect(result.parameters[0].paramName).toBe("P_DEPT_ID");
  });

  it("preview removes DATAZEN_FILTERS placeholder", () => {
    const def = makeValidDef();
    const result = buildVisualPreview(def);
    expect(result.sql).not.toContain("DATAZEN_FILTERS");
    expect(result.sql).not.toContain("DATAX_FILTERS");
    expect(result.sql).toContain("1 = 1");
  });

  it("handles multiple joins in correct order", () => {
    const def = makeValidDef({
      sources: [
        { alias: "e", sourceId: 1, oracleOwner: "HR", oracleName: "EMPLOYEES" },
        { alias: "d", sourceId: 2, oracleOwner: "HR", oracleName: "DEPARTMENTS" },
        { alias: "l", sourceId: 3, oracleOwner: "HR", oracleName: "LOCATIONS" },
      ],
      joins: [
        { type: "INNER", sourceAlias: "d", on: [{ left: "e.DEPT_ID", right: "d.DEPT_ID" }] },
        { type: "LEFT", sourceAlias: "l", on: [{ left: "d.LOCATION_ID", right: "l.LOCATION_ID" }] },
      ],
      columns: [
        { ...makeValidDef().columns[0], sourceAlias: "e" },
        { ...makeValidDef().columns[1], sourceAlias: "l", columnName: "CITY", resultAlias: "CITY", displayLabel: "City" },
      ],
    });
    const result = buildVisualQuery(def);
    expect(result.sql).toContain('INNER JOIN "HR"."DEPARTMENTS" "D"');
    expect(result.sql).toContain('LEFT JOIN "HR"."LOCATIONS" "L"');
  });
});
