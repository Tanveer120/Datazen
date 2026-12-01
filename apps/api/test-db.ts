import { initPool, closePool, getConnection } from "./src/oracle/pool.js";
import { applyDescribeResults } from "./src/services/sqlReportService.js";

async function run() {
  await initPool();
  const conn = await getConnection();
  try {
    const bindNames = ["P_START_DATE", "P_END_DATE"];
    const inClauseBinds = new Set<string>(); // none in IN clause

    const singleValueBinds = bindNames.filter(
      (name) => !inClauseBinds.has(name.toLowerCase()) &&
        (!name.toLowerCase().startsWith("dx_"))
    );
  
    const multiParamInputs = bindNames
      .filter((name) => inClauseBinds.has(name.toLowerCase()))
      .map((name, idx) => ({
        paramName: name,
        displayLabel: name.replace(/^P_/i, "").replace(/_/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase()),
        dataxDataType: "TEXT" as string,
        isRequired: true,
        isMultiValue: true,
        uiControl: "TEXT" as string,
        displayOrder: idx + 1,
      }));
  
    const singleParamInputs = singleValueBinds.map((name, idx) => ({
      paramName: name,
      displayLabel: name.replace(/^P_/i, "").replace(/_/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase()),
      dataxDataType: "TEXT" as string,
      isRequired: true,
      isMultiValue: false,
      uiControl: "TEXT" as string,
      displayOrder: multiParamInputs.length + idx + 1,
    }));
  
    const paramInputs = [...multiParamInputs, ...singleParamInputs];
    console.log(paramInputs);
  } catch(e) {
    console.error(e);
  } finally {
    await conn.rollback();
    await conn.close();
    await closePool();
  }
}
run();
