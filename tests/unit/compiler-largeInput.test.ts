import { describe, it, expect } from "vitest";
import { buildLargeInputFragment, largeInputSessionBindName } from "../../apps/api/src/domain/compiler/largeInput.js";
import { BindMap } from "../../apps/api/src/domain/compiler/binds.js";

describe("buildLargeInputFragment", () => {
  it("generates EXISTS for INCLUDE mode with TEXT type", () => {
    const binds = new BindMap();
    const sql = buildLargeInputFragment(
      { columnExpr: '"OWNER"', dataType: "TEXT", mode: "INCLUDE" },
      binds
    );
    expect(sql).toContain("EXISTS");
    expect(sql).toContain("DX_TMP_TEXT");
    expect(sql).toContain('"DX_LI".SESSION_ID = :dx_large_session_id');
    expect(sql).toContain('"DX_LI".VAL = "OWNER"');
    expect(sql).not.toContain("NOT EXISTS");
  });

  it("generates NOT EXISTS for EXCLUDE mode", () => {
    const binds = new BindMap();
    const sql = buildLargeInputFragment(
      { columnExpr: '"STATUS"', dataType: "TEXT", mode: "EXCLUDE" },
      binds
    );
    expect(sql).toContain("NOT EXISTS");
    expect(sql).toContain("DX_TMP_TEXT");
  });

  it("uses DX_TMP_NUMBER for NUMBER type", () => {
    const binds = new BindMap();
    const sql = buildLargeInputFragment(
      { columnExpr: '"ID"', dataType: "NUMBER", mode: "INCLUDE" },
      binds
    );
    expect(sql).toContain("DX_TMP_NUMBER");
  });

  it("uses DX_TMP_DATE for DATE type", () => {
    const binds = new BindMap();
    const sql = buildLargeInputFragment(
      { columnExpr: '"CREATED_AT"', dataType: "DATE", mode: "INCLUDE" },
      binds
    );
    expect(sql).toContain("DX_TMP_DATE");
  });

  it("registers session ID bind", () => {
    const binds = new BindMap();
    buildLargeInputFragment(
      { columnExpr: '"COL"', dataType: "TEXT", mode: "INCLUDE" },
      binds
    );
    const params = binds.toParams();
    expect(Object.keys(params).some((k) => k.startsWith("dx_large_session_id"))).toBe(true);
  });
});

describe("largeInputSessionBindName", () => {
  it("returns dx_large_session_id", () => {
    expect(largeInputSessionBindName()).toBe("dx_large_session_id");
  });
});

describe("large input integration with filters compiler", () => {
  it("uses GTT semi-join when value is __LARGE_INPUT__ marker", async () => {
    const { compileFilters } = await import("../../apps/api/src/domain/compiler/filters.js");
    const { BindMap: BindMapClass } = await import("../../apps/api/src/domain/compiler/binds.js");

    const binds = new BindMapClass();
    const tree = {
      type: "group" as const,
      logic: "AND" as const,
      children: [
        {
          type: "condition" as const,
          fieldKey: "owner",
          operator: "IN",
          value: ["__LARGE_INPUT__"],
        },
      ],
    };

    const fields = [
      {
        fieldKey: "owner",
        expression: '"OWNER"',
        dataxDataType: "TEXT",
        isCaseInsensitive: false,
        isLargeInputEnabled: true,
      },
    ];

    const sql = compileFilters(tree, fields, binds);
    expect(sql).toContain("EXISTS");
    expect(sql).toContain("DX_TMP_TEXT");
  });

  it("uses normal IN-list when value is not __LARGE_INPUT__ marker", async () => {
    const { compileFilters } = await import("../../apps/api/src/domain/compiler/filters.js");
    const { BindMap: BindMapClass } = await import("../../apps/api/src/domain/compiler/binds.js");

    const binds = new BindMapClass();
    const tree = {
      type: "group" as const,
      logic: "AND" as const,
      children: [
        {
          type: "condition" as const,
          fieldKey: "owner",
          operator: "IN",
          value: ["SCOTT", "HR"],
        },
      ],
    };

    const fields = [
      {
        fieldKey: "owner",
        expression: '"OWNER"',
        dataxDataType: "TEXT",
        isCaseInsensitive: false,
      },
    ];

    const sql = compileFilters(tree, fields, binds);
    expect(sql).not.toContain("EXISTS");
    expect(sql).toContain("IN");
  });
});
