-- S0003__report_categories.sql
-- Seed default report categories

MERGE INTO REPORT_CATEGORIES rc USING (
  SELECT 1 AS ORDR, 'FINANCE'      AS CODE, 'Finance'        AS NAME, 'Financial reports and statements' AS DESCp FROM DUAL UNION ALL
  SELECT 2, 'OPERATIONS',            'Operations',         'Operational reports and dashboards'         FROM DUAL UNION ALL
  SELECT 3, 'COMPLIANCE',            'Compliance',         'Regulatory and compliance reports'          FROM DUAL UNION ALL
  SELECT 4, 'SALES',                 'Sales',              'Sales and revenue reports'                  FROM DUAL UNION ALL
  SELECT 5, 'HR',                    'Human Resources',    'HR and workforce reports'                   FROM DUAL UNION ALL
  SELECT 6, 'INVENTORY',             'Inventory',          'Inventory and stock reports'                FROM DUAL UNION ALL
  SELECT 7, 'CUSTOMER',              'Customer',           'Customer analytics and reports'             FROM DUAL UNION ALL
  SELECT 8, 'GENERAL',               'General',            'General purpose reports'                    FROM DUAL
) src ON (UPPER(rc.CATEGORY_CODE) = UPPER(src.CODE))
WHEN NOT MATCHED THEN INSERT (CATEGORY_CODE, CATEGORY_NAME, DESCRIPTION, DISPLAY_ORDER)
  VALUES (src.CODE, src.NAME, src.DESCP, src.ORDR);
