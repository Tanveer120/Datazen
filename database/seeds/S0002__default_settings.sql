-- S0002__default_settings.sql
-- Seed default operational settings matching .env defaults

MERGE INTO APPLICATION_SETTINGS s USING (
  SELECT 'default_page_size'         AS KEY, '50'    AS VAL, 'NUMBER' AS DT, 'Default page size for grid results' AS DESCp FROM DUAL UNION ALL
  SELECT 'max_page_size',            '500',           'NUMBER', 'Maximum allowed page size'                FROM DUAL UNION ALL
  SELECT 'max_rows_grid',            '10000',         'NUMBER', 'Maximum rows returned by grid endpoint'    FROM DUAL UNION ALL
  SELECT 'max_rows_export',          '500000',        'NUMBER', 'Maximum rows in Excel export'              FROM DUAL UNION ALL
  SELECT 'query_timeout_sec',        '120',           'NUMBER', 'Default query timeout in seconds'          FROM DUAL UNION ALL
  SELECT 'export_timeout_sec',       '900',           'NUMBER', 'Export timeout in seconds'                 FROM DUAL UNION ALL
  SELECT 'max_concurrent_executions','10',            'NUMBER', 'Global concurrent execution limit'         FROM DUAL UNION ALL
  SELECT 'max_output_columns',       '60',            'NUMBER', 'Maximum output columns per report'         FROM DUAL UNION ALL
  SELECT 'max_large_input_values',   '50000',         'NUMBER', 'Maximum values in large input sets'        FROM DUAL UNION ALL
  SELECT 'slow_execution_ms',        '10000',         'NUMBER', 'Slow execution warning threshold (ms)'     FROM DUAL
) src ON (s.SETTING_KEY = src.KEY)
WHEN NOT MATCHED THEN INSERT (SETTING_KEY, SETTING_VALUE, DATATYPE, DESCRIPTION)
  VALUES (src.KEY, src.VAL, src.DT, src.DESCP);
