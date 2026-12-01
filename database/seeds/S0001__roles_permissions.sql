-- S0001__roles_permissions.sql
-- Seed the V1 permission catalogue and role assignments

-- Permissions
MERGE INTO PERMISSIONS p USING (
  SELECT 'user.manage'         AS CODE, 'Manage users' AS DESCRIPT, 'admin' AS CAT FROM DUAL UNION ALL
  SELECT 'role.manage',        'Manage roles',          'admin'    FROM DUAL UNION ALL
  SELECT 'datasource.manage',  'Manage data sources',   'admin'    FROM DUAL UNION ALL
  SELECT 'report.create',      'Create reports',        'report'   FROM DUAL UNION ALL
  SELECT 'report.edit.any',    'Edit any report',       'report'   FROM DUAL UNION ALL
  SELECT 'report.publish',     'Publish reports',       'report'   FROM DUAL UNION ALL
  SELECT 'report.archive',     'Archive reports',       'report'   FROM DUAL UNION ALL
  SELECT 'report.permission.manage', 'Manage report permissions', 'report' FROM DUAL UNION ALL
  SELECT 'report.run',         'Run reports',           'report'   FROM DUAL UNION ALL
  SELECT 'template.manage.own','Manage own templates',  'template' FROM DUAL UNION ALL
  SELECT 'execution.view.all', 'View all executions',   'execution' FROM DUAL UNION ALL
  SELECT 'audit.view',         'View audit trail',      'admin'    FROM DUAL UNION ALL
  SELECT 'settings.manage',    'Manage settings',       'admin'    FROM DUAL
) src ON (p.PERMISSION_CODE = src.CODE)
WHEN NOT MATCHED THEN INSERT (PERMISSION_CODE, DESCRIPTION, CATEGORY)
  VALUES (src.CODE, src.DESCRIPT, src.CAT);

-- Roles
MERGE INTO ROLES r USING (
  SELECT 'SYS_ADMIN'   AS CODE, 'System Administrator'  AS NAME, 'Full system access' AS DESCp, 'Y' AS SYS FROM DUAL UNION ALL
  SELECT 'REPORT_ADMIN',         'Report Administrator',  'Manage reports and data sources', 'N'         FROM DUAL UNION ALL
  SELECT 'USER',                 'Standard User',         'Run reports and manage templates', 'N'         FROM DUAL
) src ON (UPPER(r.ROLE_CODE) = UPPER(src.CODE))
WHEN NOT MATCHED THEN INSERT (ROLE_CODE, ROLE_NAME, DESCRIPTION, IS_SYSTEM)
  VALUES (src.CODE, src.NAME, src.DESCp, src.SYS);

-- SYS_ADMIN gets all permissions
MERGE INTO ROLE_PERMISSIONS rp USING (
  SELECT r.ROLE_ID, p.PERMISSION_CODE
  FROM ROLES r, PERMISSIONS p
  WHERE UPPER(r.ROLE_CODE) = 'SYS_ADMIN'
) src ON (rp.ROLE_ID = src.ROLE_ID AND rp.PERMISSION_CODE = src.PERMISSION_CODE)
WHEN NOT MATCHED THEN INSERT (ROLE_ID, PERMISSION_CODE)
  VALUES (src.ROLE_ID, src.PERMISSION_CODE);

-- REPORT_ADMIN gets report + template + execution permissions
MERGE INTO ROLE_PERMISSIONS rp USING (
  SELECT r.ROLE_ID, p.PERMISSION_CODE
  FROM ROLES r, PERMISSIONS p
  WHERE UPPER(r.ROLE_CODE) = 'REPORT_ADMIN'
    AND p.PERMISSION_CODE IN ('report.create','report.edit.any','report.publish','report.archive',
                               'report.permission.manage','report.run','template.manage.own',
                               'execution.view.all','datasource.manage')
) src ON (rp.ROLE_ID = src.ROLE_ID AND rp.PERMISSION_CODE = src.PERMISSION_CODE)
WHEN NOT MATCHED THEN INSERT (ROLE_ID, PERMISSION_CODE)
  VALUES (src.ROLE_ID, src.PERMISSION_CODE);

-- USER gets run + template permissions
MERGE INTO ROLE_PERMISSIONS rp USING (
  SELECT r.ROLE_ID, p.PERMISSION_CODE
  FROM ROLES r, PERMISSIONS p
  WHERE UPPER(r.ROLE_CODE) = 'USER'
    AND p.PERMISSION_CODE IN ('report.run','template.manage.own')
) src ON (rp.ROLE_ID = src.ROLE_ID AND rp.PERMISSION_CODE = src.PERMISSION_CODE)
WHEN NOT MATCHED THEN INSERT (ROLE_ID, PERMISSION_CODE)
  VALUES (src.ROLE_ID, src.PERMISSION_CODE);
