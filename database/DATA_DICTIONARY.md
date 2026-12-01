# DataZen Data Dictionary

**Oracle Schema:** RPTAPP | **Database:** Oracle XE 23ai (localhost:1521/XEPDB1) | **Generated:** 2026-08-26

---

## Table of Contents

1. [Identity & Access Management](#1-identity--access-management)
   - [USERS](#users)
   - [ROLES](#roles)
   - [PERMISSIONS](#permissions)
   - [ROLE_PERMISSIONS](#role_permissions)
   - [USER_ROLES](#user_roles)
   - [USER_SESSIONS](#user_sessions)
2. [Data Sources](#2-data-sources)
   - [DATA_SOURCES](#data_sources)
   - [DATA_SOURCE_COLUMNS](#data_source_columns)
3. [Report Definitions](#3-report-definitions)
   - [REPORT_CATEGORIES](#report_categories)
   - [REPORTS](#reports)
   - [REPORT_VERSIONS](#report_versions)
   - [REPORT_COLUMNS](#report_columns)
   - [REPORT_FILTER_FIELDS](#report_filter_fields)
   - [REPORT_FILTER_OPERATORS](#report_filter_operators)
   - [LOOKUP_QUERIES](#lookup_queries)
   - [REPORT_PARAMETERS](#report_parameters)
4. [Report Permissions](#4-report-permissions)
   - [REPORT_PERMISSIONS](#report_permissions)
   - [REPORT_COLUMN_RESTRICTIONS](#report_column_restrictions)
5. [Templates & Favorites](#5-templates--favorites)
   - [REPORT_TEMPLATES](#report_templates)
   - [REPORT_FAVORITES](#report_favorites)
6. [Execution & Audit](#6-execution--audit)
   - [REPORT_EXECUTIONS](#report_executions)
   - [AUDIT_EVENTS](#audit_events)
7. [Application Settings](#7-application-settings)
   - [APPLICATION_SETTINGS](#application_settings)
8. [Global Temporary Tables](#8-global-temporary-tables)
   - [DX_TMP_TEXT](#dx_tmp_text)
   - [DX_TMP_NUMBER](#dx_tmp_number)
   - [DX_TMP_DATE](#dx_tmp_date)
9. [Triggers](#9-triggers)
10. [Seed Data Reference](#10-seed-data-reference)

---

## 1. Identity & Access Management

### USERS

| # | Column | Type | Nullable | Default | Constraints |
|---|--------|------|----------|---------|-------------|
| 1 | USER_ID | NUMBER | NO | identity | **PK** |
| 2 | USERNAME | VARCHAR2(64) | NO | — | UNIQUE(UPPER) |
| 3 | DISPLAY_NAME | VARCHAR2(128) | YES | — | — |
| 4 | EMAIL | VARCHAR2(255) | YES | — | — |
| 5 | PASSWORD_HASH | VARCHAR2(255) | YES | — | — |
| 6 | AUTH_PROVIDER | VARCHAR2(16) | NO | 'LOCAL' | — |
| 7 | EXTERNAL_SUBJECT | VARCHAR2(255) | YES | — | — |
| 8 | IS_ACTIVE | CHAR(1) | NO | 'Y' | CHECK IN ('Y','N') |
| 9 | MUST_CHANGE_PASSWORD | CHAR(1) | NO | 'N' | CHECK IN ('Y','N') |
| 10 | FAILED_LOGIN_COUNT | NUMBER | NO | 0 | — |
| 11 | LOCKED_UNTIL | DATE | YES | — | — |
| 12 | LAST_LOGIN_AT | DATE | YES | — | — |
| 13 | PASSWORD_CHANGED_AT | DATE | YES | — | — |
| 14 | SESSION_EPOCH | NUMBER | NO | 0 | — |
| 15 | CREATED_AT | DATE | NO | SYSDATE | — |
| 16 | CREATED_BY | VARCHAR2(64) | YES | — | — |
| 17 | UPDATED_AT | DATE | NO | SYSDATE | — |
| 18 | UPDATED_BY | VARCHAR2(64) | YES | — | — |

**Indexes:** `UX_USERS_USERNAME` UNIQUE on `(UPPER(USERNAME))`

**Seeded data:** 1 row — admin user (USER_ID=3, USERNAME='admin', AUTH_PROVIDER='LOCAL')

---

### ROLES

| # | Column | Type | Nullable | Default | Constraints |
|---|--------|------|----------|---------|-------------|
| 1 | ROLE_ID | NUMBER | NO | identity | **PK** |
| 2 | ROLE_CODE | VARCHAR2(32) | NO | — | UNIQUE(UPPER) |
| 3 | ROLE_NAME | VARCHAR2(64) | NO | — | — |
| 4 | DESCRIPTION | VARCHAR2(256) | YES | — | — |
| 5 | IS_SYSTEM | CHAR(1) | NO | 'N' | CHECK IN ('Y','N') |
| 6 | CREATED_AT | DATE | NO | SYSDATE | — |
| 7 | CREATED_BY | VARCHAR2(64) | YES | — | — |
| 8 | UPDATED_AT | DATE | NO | SYSDATE | — |
| 9 | UPDATED_BY | VARCHAR2(64) | YES | — | — |

**Seeded data:**

| ROLE_ID | ROLE_CODE | ROLE_NAME | IS_SYSTEM |
|---------|-----------|-----------|-----------|
| 1 | SYS_ADMIN | System Administrator | Y |
| 2 | REPORT_ADMIN | Report Administrator | N |
| 3 | USER | Standard User | N |

---

### PERMISSIONS

| # | Column | Type | Nullable | Constraints |
|---|--------|------|----------|-------------|
| 1 | PERMISSION_CODE | VARCHAR2(64) | NO | **PK** |
| 2 | DESCRIPTION | VARCHAR2(256) | YES | — |
| 3 | CATEGORY | VARCHAR2(64) | YES | — |

**Seeded data (13 permissions):**

| PERMISSION_CODE | DESCRIPTION | CATEGORY |
|---|---|---|
| user.manage | Manage users | admin |
| role.manage | Manage roles | admin |
| datasource.manage | Manage data sources | admin |
| report.create | Create reports | report |
| report.edit.any | Edit any report | report |
| report.publish | Publish reports | report |
| report.archive | Archive reports | report |
| report.permission.manage | Manage report permissions | report |
| report.run | Run reports | report |
| template.manage.own | Manage own templates | template |
| execution.view.all | View all executions | execution |
| audit.view | View audit trail | admin |
| settings.manage | Manage settings | admin |

---

### ROLE_PERMISSIONS

| # | Column | Type | Nullable | Constraints |
|---|--------|------|----------|-------------|
| 1 | ROLE_ID | NUMBER | NO | **PK**, FK → ROLES(ROLE_ID) ON DELETE CASCADE |
| 2 | PERMISSION_CODE | VARCHAR2(64) | NO | **PK**, FK → PERMISSIONS(PERMISSION_CODE) |

**Assignment matrix:**

| Role | Permissions |
|------|-------------|
| SYS_ADMIN | All 13 permissions |
| REPORT_ADMIN | report.create, report.edit.any, report.publish, report.archive, report.permission.manage, report.run, template.manage.own, execution.view.all, datasource.manage |
| USER | report.run, template.manage.own |

---

### USER_ROLES

| # | Column | Type | Nullable | Default | Constraints |
|---|--------|------|----------|---------|-------------|
| 1 | USER_ID | NUMBER | NO | — | **PK**, FK → USERS(USER_ID) |
| 2 | ROLE_ID | NUMBER | NO | — | **PK**, FK → ROLES(ROLE_ID) ON DELETE CASCADE |
| 3 | GRANTED_AT | DATE | NO | SYSDATE | — |
| 4 | GRANTED_BY | VARCHAR2(64) | YES | — | — |

**Seeded data:** admin user (USER_ID=3) assigned SYS_ADMIN (ROLE_ID=1)

---

### USER_SESSIONS

| # | Column | Type | Nullable | Constraints |
|---|--------|------|----------|-------------|
| 1 | SESSION_ID | VARCHAR2(36) | NO | **PK** |
| 2 | USER_ID | NUMBER | NO | FK → USERS(USER_ID) |
| 3 | REFRESH_TOKEN_HASH | VARCHAR2(64) | NO | UNIQUE |
| 4 | ISSUED_AT | DATE | NO | DEFAULT SYSDATE |
| 5 | EXPIRES_AT | DATE | NO | — |
| 6 | ABSOLUTE_EXPIRES_AT | DATE | NO | — |
| 7 | REVOKED_AT | DATE | YES | — |
| 8 | REVOKE_REASON | VARCHAR2(128) | YES | — |
| 9 | IP_ADDRESS | VARCHAR2(45) | YES | — |
| 10 | USER_AGENT | VARCHAR2(512) | YES | — |
| 11 | ROTATED_FROM | VARCHAR2(36) | YES | FK → USER_SESSIONS(SESSION_ID) |

**Indexes:** `IX_US_USER_REVOKED` on `(USER_ID, REVOKED_AT)`

---

## 2. Data Sources

### DATA_SOURCES

| # | Column | Type | Nullable | Default | Constraints |
|---|--------|------|----------|---------|-------------|
| 1 | SOURCE_ID | NUMBER | NO | identity | **PK** |
| 2 | SOURCE_NAME | VARCHAR2(128) | NO | — | UNIQUE(UPPER) |
| 3 | DISPLAY_NAME | VARCHAR2(256) | YES | — | — |
| 4 | ORACLE_OWNER | VARCHAR2(128) | NO | — | — |
| 5 | ORACLE_NAME | VARCHAR2(128) | NO | — | — |
| 6 | OBJECT_TYPE | VARCHAR2(16) | NO | — | CHECK IN ('TABLE','VIEW') |
| 7 | IS_ACTIVE | CHAR(1) | NO | 'Y' | CHECK IN ('Y','N') |
| 8 | DESCRIPTION | VARCHAR2(512) | YES | — | — |
| 9 | LAST_INTROSPECTED_AT | DATE | YES | — | — |
| 10 | CREATED_AT | DATE | NO | SYSDATE | — |
| 11 | CREATED_BY | VARCHAR2(64) | YES | — | — |
| 12 | UPDATED_AT | DATE | NO | SYSDATE | — |
| 13 | UPDATED_BY | VARCHAR2(64) | YES | — | — |

**Indexes:** `UX_DS_SOURCE_NAME` UNIQUE on `(UPPER(SOURCE_NAME))`, `UX_DS_ORACLE_OBJ` UNIQUE on `(UPPER(ORACLE_OWNER), UPPER(ORACLE_NAME))`

**Seeded data:**

| SOURCE_ID | SOURCE_NAME | ORACLE_OWNER | ORACLE_NAME | OBJECT_TYPE | IS_ACTIVE |
|-----------|-------------|--------------|-------------|-------------|-----------|
| 22 | dx_test_users | — | — | — | N |
| 47 | oracle_objects | ALL_OBJECTS | ALL_OBJECTS | VIEW | Y |
| 48 | oracle_tables | ALL_TABLES | ALL_TABLES | VIEW | Y |
| 49 | user_tab_cols | USER_TAB_COLUMNS | USER_TAB_COLUMNS | VIEW | Y |

---

### DATA_SOURCE_COLUMNS

| # | Column | Type | Nullable | Default | Constraints |
|---|--------|------|----------|---------|-------------|
| 1 | SOURCE_ID | NUMBER | NO | — | **PK**, FK → DATA_SOURCES(SOURCE_ID) ON DELETE CASCADE |
| 2 | COLUMN_NAME | VARCHAR2(128) | NO | — | **PK** |
| 3 | ORDINAL_POSITION | NUMBER | NO | — | — |
| 4 | ORACLE_DATA_TYPE | VARCHAR2(128) | NO | — | — |
| 5 | DATAX_DATA_TYPE | VARCHAR2(16) | NO | — | CHECK IN ('TEXT','NUMBER','DATE','CLOB') |
| 6 | DATA_LENGTH | NUMBER | YES | — | — |
| 7 | DATA_PRECISION | NUMBER | YES | — | — |
| 8 | DATA_SCALE | NUMBER | YES | — | — |
| 9 | IS_NULLABLE | CHAR(1) | NO | 'Y' | CHECK IN ('Y','N') |
| 10 | IS_SENSITIVE | CHAR(1) | NO | 'N' | CHECK IN ('Y','N') |
| 11 | CREATED_AT | DATE | NO | SYSDATE | — |

**Seeded data:** 20 columns from ALL_OBJECTS for SOURCE_ID=47 (oracle_objects)

---

## 3. Report Definitions

### REPORT_CATEGORIES

| # | Column | Type | Nullable | Default | Constraints |
|---|--------|------|----------|---------|-------------|
| 1 | CATEGORY_ID | NUMBER | NO | identity | **PK** |
| 2 | CATEGORY_CODE | VARCHAR2(64) | NO | — | UNIQUE(UPPER) |
| 3 | CATEGORY_NAME | VARCHAR2(128) | NO | — | — |
| 4 | DESCRIPTION | VARCHAR2(512) | YES | — | — |
| 5 | DISPLAY_ORDER | NUMBER | NO | 0 | — |
| 6 | IS_ACTIVE | CHAR(1) | NO | 'Y' | CHECK IN ('Y','N') |
| 7 | CREATED_AT | DATE | NO | SYSDATE | — |
| 8 | UPDATED_AT | DATE | NO | SYSDATE | — |

**Seeded data (8 categories):**

| CATEGORY_ID | CATEGORY_CODE | CATEGORY_NAME | DISPLAY_ORDER |
|-------------|---------------|---------------|---------------|
| 1 | FINANCE | Finance | 1 |
| 2 | OPERATIONS | Operations | 2 |
| 3 | COMPLIANCE | Compliance | 3 |
| 4 | SALES | Sales | 4 |
| 5 | HR | Human Resources | 5 |
| 6 | INVENTORY | Inventory | 6 |
| 7 | CUSTOMER | Customer | 7 |
| 8 | GENERAL | General | 8 |

---

### REPORTS

| # | Column | Type | Nullable | Default | Constraints |
|---|--------|------|----------|---------|-------------|
| 1 | REPORT_ID | NUMBER | NO | identity | **PK** |
| 2 | REPORT_NAME | VARCHAR2(128) | NO | — | — |
| 3 | REPORT_CODE | VARCHAR2(64) | NO | — | UNIQUE(UPPER) |
| 4 | DESCRIPTION | VARCHAR2(512) | YES | — | — |
| 5 | CATEGORY_ID | NUMBER | YES | — | FK → REPORT_CATEGORIES(CATEGORY_ID) |
| 6 | OWNER_USER_ID | NUMBER | NO | — | FK → USERS(USER_ID) |
| 7 | CURRENT_VERSION_ID | NUMBER | YES | — | FK → REPORT_VERSIONS(VERSION_ID) |
| 8 | IS_ARCHIVED | CHAR(1) | NO | 'N' | CHECK IN ('Y','N') |
| 9 | CREATED_AT | DATE | NO | SYSDATE | — |
| 10 | CREATED_BY | VARCHAR2(64) | YES | — | — |
| 11 | UPDATED_AT | DATE | NO | SYSDATE | — |
| 12 | UPDATED_BY | VARCHAR2(64) | YES | — | — |

**Seeded data (6 core reports + 16 legacy test reports):**

| REPORT_ID | REPORT_NAME | REPORT_CODE | CATEGORY_ID | STATUS | SQL_MODE |
|-----------|-------------|-------------|-------------|--------|----------|
| 78 | Object Inventory | OBJ_INV_001 | 2 (Operations) | PUBLISHED | WRAP |
| 79 | Table Catalog | TBL_CAT_001 | 2 (Operations) | PUBLISHED | WRAP |
| 80 | Column Definitions | COL_DEF_001 | 8 (General) | DRAFT | WRAP |
| 81 | Index Analysis | IDX_ANA_001 | 2 (Operations) | PUBLISHED | PLACEHOLDER |
| 82 | DataZen Schema Summary | DX_SCHEMA | 8 (General) | PUBLISHED | WRAP |
| 83 | Audit Trail | AUDIT_TRAIL | 3 (Compliance) | PUBLISHED | WRAP |

---

### REPORT_VERSIONS

| # | Column | Type | Nullable | Default | Constraints |
|---|--------|------|----------|---------|-------------|
| 1 | VERSION_ID | NUMBER | NO | identity | **PK** |
| 2 | REPORT_ID | NUMBER | NO | — | FK → REPORTS(REPORT_ID) |
| 3 | VERSION_NUMBER | NUMBER | NO | — | — |
| 4 | STATUS | VARCHAR2(16) | NO | 'DRAFT' | CHECK IN ('DRAFT','TESTING','PUBLISHED','SUPERSEDED','ARCHIVED') |
| 5 | REPORT_MODE | VARCHAR2(16) | NO | — | CHECK IN ('VISUAL','SQL') |
| 6 | SQL_MODE | VARCHAR2(16) | YES | — | CHECK IN ('WRAP','PLACEHOLDER') |
| 7 | SQL_TEXT | CLOB | YES | — | — |
| 8 | ADMIN_BASE_FILTER_JSON | CLOB | YES | — | — |
| 9 | VISUAL_DEFINITION_JSON | CLOB | YES | — | — |
| 10 | DEFAULT_SORT_JSON | CLOB | YES | — | — |
| 11 | ROW_LIMIT | NUMBER | YES | — | — |
| 12 | TIMEOUT_SECONDS | NUMBER | YES | — | — |
| 13 | DEFINITION_HASH | VARCHAR2(64) | YES | — | — |
| 14 | PUBLISHED_AT | DATE | YES | — | — |
| 15 | SUPERSEDED_AT | DATE | YES | — | — |
| 16 | CREATED_AT | DATE | NO | SYSDATE | — |
| 17 | CREATED_BY | VARCHAR2(64) | YES | — | — |
| 18 | UPDATED_AT | DATE | NO | SYSDATE | — |
| 19 | UPDATED_BY | VARCHAR2(64) | YES | — | — |

**Unique constraints:**
- `UX_RV_ONE_PUBLISHED` — at most one PUBLISHED version per report
- `UX_RV_ONE_ACTIVE` — at most one DRAFT/TESTING version per report

**State machine:** DRAFT → TESTING → PUBLISHED → SUPERSEDED → ARCHIVED (enforced by trigger)

**Seeded SQL texts:**

| VERSION_ID | REPORT_ID | SQL_TEXT |
|------------|-----------|----------|
| 77 | 78 | `SELECT OWNER, OBJECT_NAME, OBJECT_ID, OBJECT_TYPE, STATUS, CREATED, LAST_DDL_TIME FROM ALL_OBJECTS WHERE 1=1` |
| 78 | 79 | `SELECT OWNER, TABLE_NAME, NUM_ROWS, BLOCKS, LAST_ANALYZED FROM ALL_TABLES WHERE 1=1` |
| 79 | 80 | `SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE, DATA_LENGTH, NULLABLE, COLUMN_ID FROM USER_TAB_COLUMNS WHERE 1=1` |
| 80 | 81 | `SELECT OWNER, INDEX_NAME, TABLE_NAME, UNIQUENESS, NUM_ROWS, DISTINCT_KEYS FROM ALL_INDEXES WHERE OWNER = :P_OWNER` |
| 81 | 82 | `SELECT TABLE_NAME, NUM_ROWS, BLOCKS, LAST_ANALYZED FROM USER_TABLES ORDER BY TABLE_NAME` |
| 82 | 83 | `SELECT EVENT_CATEGORY, EVENT_TYPE, OUTCOME, ACTOR_USERNAME, TARGET_TYPE, TARGET_LABEL, OCCURRED_AT FROM AUDIT_EVENTS WHERE 1=1 ORDER BY OCCURRED_AT DESC` |

---

### REPORT_COLUMNS

| # | Column | Type | Nullable | Default | Constraints |
|---|--------|------|----------|---------|-------------|
| 1 | COLUMN_ID | NUMBER | NO | identity | **PK** |
| 2 | VERSION_ID | NUMBER | NO | — | FK → REPORT_VERSIONS(VERSION_ID) ON DELETE CASCADE |
| 3 | COLUMN_KEY | VARCHAR2(128) | NO | — | UNIQUE per VERSION_ID |
| 4 | RESULT_ALIAS | VARCHAR2(64) | NO | — | UNIQUE per VERSION_ID |
| 5 | SOURCE_EXPRESSION | VARCHAR2(512) | NO | — | — |
| 6 | DISPLAY_LABEL | VARCHAR2(128) | NO | — | — |
| 7 | DATAX_DATA_TYPE | VARCHAR2(16) | NO | — | CHECK IN ('TEXT','NUMBER','DATE','CLOB') |
| 8 | FORMAT_MASK | VARCHAR2(128) | YES | — | — |
| 9 | IS_SELECTABLE | CHAR(1) | NO | 'Y' | CHECK IN ('Y','N') |
| 10 | IS_DEFAULT_OUTPUT | CHAR(1) | NO | 'N' | CHECK IN ('Y','N') |
| 11 | IS_SORTABLE | CHAR(1) | NO | 'N' | CHECK IN ('Y','N') |
| 12 | IS_SENSITIVE | CHAR(1) | NO | 'N' | CHECK IN ('Y','N') |
| 13 | DISPLAY_ORDER | NUMBER | NO | — | — |
| 14 | CREATED_AT | DATE | NO | SYSDATE | — |
| 15 | UPDATED_AT | DATE | NO | SYSDATE | — |

**Source expressions pattern:** All use `"DX_BASE".<COLUMN_NAME>` wrapping the user SQL in a subquery aliased as `DX_BASE`.

---

### REPORT_FILTER_FIELDS

| # | Column | Type | Nullable | Default | Constraints |
|---|--------|------|----------|---------|-------------|
| 1 | FILTER_FIELD_ID | NUMBER | NO | identity | **PK** |
| 2 | VERSION_ID | NUMBER | NO | — | FK → REPORT_VERSIONS(VERSION_ID) ON DELETE CASCADE |
| 3 | FIELD_KEY | VARCHAR2(128) | NO | — | UNIQUE per VERSION_ID |
| 4 | DISPLAY_LABEL | VARCHAR2(128) | NO | — | — |
| 5 | EXPRESSION | VARCHAR2(512) | NO | — | — |
| 6 | DATAX_DATA_TYPE | VARCHAR2(16) | NO | — | CHECK IN ('TEXT','NUMBER','DATE','CLOB') |
| 7 | IS_CASE_INSENSITIVE | CHAR(1) | NO | 'N' | CHECK IN ('Y','N') |
| 8 | IS_LARGE_INPUT_ENABLED | CHAR(1) | NO | 'N' | CHECK IN ('Y','N') |
| 9 | VALUE_SOURCE | VARCHAR2(16) | NO | 'NONE' | CHECK IN ('STATIC','LOOKUP','NONE') |
| 10 | STATIC_VALUES_JSON | CLOB | YES | — | — |
| 11 | LOOKUP_QUERY_ID | NUMBER | YES | — | FK → LOOKUP_QUERIES(LOOKUP_QUERY_ID) |
| 12 | DISPLAY_ORDER | NUMBER | NO | — | — |
| 13 | CREATED_AT | DATE | NO | SYSDATE | — |
| 14 | UPDATED_AT | DATE | NO | SYSDATE | — |

**Seeded filters per report:**

| Report | FIELD_KEY | EXPRESSION | OPERATORS |
|--------|-----------|------------|-----------|
| Object Inventory | owner | "DX_BASE"."OWNER" | EQ,NE,LIKE,IN,NOT_IN |
| Object Inventory | object_type | "DX_BASE"."OBJECT_TYPE" | EQ,NE,LIKE,IN,NOT_IN |
| Object Inventory | status | "DX_BASE"."STATUS" | EQ,NE |
| Table Catalog | owner | "DX_BASE"."OWNER" | EQ,NE,LIKE,IN,NOT_IN |
| Table Catalog | table_name | "DX_BASE"."TABLE_NAME" | EQ,NE,LIKE,IN,NOT_IN |
| Column Definitions | table_name | "DX_BASE"."TABLE_NAME" | EQ,NE,LIKE,IN,NOT_IN |
| Audit Trail | event_category | "DX_BASE"."EVENT_CATEGORY" | EQ,NE |
| Audit Trail | outcome | "DX_BASE"."OUTCOME" | EQ,NE |
| Audit Trail | actor_username | "DX_BASE"."ACTOR_USERNAME" | EQ,LIKE |

---

### REPORT_FILTER_OPERATORS

| # | Column | Type | Nullable | Constraints |
|---|--------|------|----------|-------------|
| 1 | FILTER_FIELD_ID | NUMBER | NO | **PK**, FK → REPORT_FILTER_FIELDS(FILTER_FIELD_ID) ON DELETE CASCADE |
| 2 | OPERATOR_CODE | VARCHAR2(32) | NO | **PK** |

**Supported operator codes:** EQ, NE, LIKE, IN, NOT_IN, GT, GE, LT, LE, BETWEEN, IS_NULL, IS_NOT_NULL

---

### LOOKUP_QUERIES

| # | Column | Type | Nullable | Default | Constraints |
|---|--------|------|----------|---------|-------------|
| 1 | LOOKUP_QUERY_ID | NUMBER | NO | identity | **PK** |
| 2 | QUERY_NAME | VARCHAR2(128) | NO | — | — |
| 3 | SQL_TEXT | CLOB | NO | — | — |
| 4 | IS_ACTIVE | CHAR(1) | NO | 'Y' | CHECK IN ('Y','N') |
| 5 | CACHE_TTL_SECONDS | NUMBER | YES | — | — |
| 6 | CREATED_AT | DATE | NO | SYSDATE | — |
| 7 | CREATED_BY | VARCHAR2(64) | YES | — | — |
| 8 | UPDATED_AT | DATE | NO | SYSDATE | — |
| 9 | UPDATED_BY | VARCHAR2(64) | YES | — | — |

---

### REPORT_PARAMETERS

| # | Column | Type | Nullable | Default | Constraints |
|---|--------|------|----------|---------|-------------|
| 1 | PARAMETER_ID | NUMBER | NO | identity | **PK** |
| 2 | VERSION_ID | NUMBER | NO | — | FK → REPORT_VERSIONS(VERSION_ID) ON DELETE CASCADE |
| 3 | PARAM_NAME | VARCHAR2(64) | NO | — | UNIQUE per VERSION_ID |
| 4 | DISPLAY_LABEL | VARCHAR2(128) | NO | — | — |
| 5 | DATAX_DATA_TYPE | VARCHAR2(16) | NO | — | CHECK IN ('TEXT','NUMBER','DATE','CLOB') |
| 6 | IS_REQUIRED | CHAR(1) | NO | 'Y' | CHECK IN ('Y','N') |
| 7 | IS_MULTI_VALUE | CHAR(1) | NO | 'N' | CHECK IN ('Y','N') |
| 8 | DEFAULT_EXPRESSION | VARCHAR2(128) | YES | — | — |
| 9 | DEFAULT_VALUE | VARCHAR2(4000) | YES | — | — |
| 10 | UI_CONTROL | VARCHAR2(32) | NO | 'TEXT' | CHECK IN ('DATE','NUMBER','TEXT','SELECT') |
| 11 | VALIDATION_RULES_JSON | CLOB | YES | — | — |
| 12 | IS_SENSITIVE | CHAR(1) | NO | 'N' | CHECK IN ('Y','N') |
| 13 | DISPLAY_ORDER | NUMBER | NO | — | — |
| 14 | CREATED_AT | DATE | NO | SYSDATE | — |
| 15 | UPDATED_AT | DATE | NO | SYSDATE | — |

**Seeded parameter:** Index Analysis report has `P_OWNER` (TEXT, required, UI_CONTROL='TEXT')

---

## 4. Report Permissions

### REPORT_PERMISSIONS

| # | Column | Type | Nullable | Default | Constraints |
|---|--------|------|----------|---------|-------------|
| 1 | PERMISSION_ID | NUMBER | NO | identity | **PK** |
| 2 | REPORT_ID | NUMBER | NO | — | FK → REPORTS(REPORT_ID) |
| 3 | GRANTEE_TYPE | VARCHAR2(16) | NO | — | CHECK IN ('ROLE','USER') |
| 4 | GRANTEE_ID | NUMBER | NO | — | — |
| 5 | CAN_RUN | CHAR(1) | NO | 'N' | CHECK IN ('Y','N') |
| 6 | CAN_EXPORT | CHAR(1) | NO | 'N' | CHECK IN ('Y','N') |
| 7 | CAN_EDIT | CHAR(1) | NO | 'N' | CHECK IN ('Y','N') |
| 8 | GRANTED_AT | DATE | NO | SYSDATE | — |
| 9 | GRANTED_BY | VARCHAR2(64) | YES | — | — |

**Index:** `UX_RP_REPORT_GRANTEE` UNIQUE on `(REPORT_ID, GRANTEE_TYPE, GRANTEE_ID)`

---

### REPORT_COLUMN_RESTRICTIONS

| # | Column | Type | Nullable | Default | Constraints |
|---|--------|------|----------|---------|-------------|
| 1 | RESTRICTION_ID | NUMBER | NO | identity | **PK** |
| 2 | REPORT_ID | NUMBER | NO | — | FK → REPORTS(REPORT_ID) |
| 3 | COLUMN_KEY | VARCHAR2(128) | NO | — | — |
| 4 | GRANTEE_TYPE | VARCHAR2(16) | NO | — | CHECK IN ('ROLE','USER') |
| 5 | GRANTEE_ID | NUMBER | NO | — | — |
| 6 | IS_HIDDEN | CHAR(1) | NO | 'Y' | CHECK IN ('Y','N') |
| 7 | CREATED_AT | DATE | NO | SYSDATE | — |
| 8 | CREATED_BY | VARCHAR2(64) | YES | — | — |

**Index:** `UX_RCR_REPORT_COL_GRANTEE` UNIQUE on `(REPORT_ID, COLUMN_KEY, GRANTEE_TYPE, GRANTEE_ID)`

---

## 5. Templates & Favorites

### REPORT_TEMPLATES

| # | Column | Type | Nullable | Default | Constraints |
|---|--------|------|----------|---------|-------------|
| 1 | TEMPLATE_ID | NUMBER | NO | identity | **PK** |
| 2 | REPORT_ID | NUMBER | NO | — | FK → REPORTS(REPORT_ID) |
| 3 | VERSION_ID | NUMBER | NO | — | FK → REPORT_VERSIONS(VERSION_ID) |
| 4 | USER_ID | NUMBER | NO | — | FK → USERS(USER_ID) |
| 5 | TEMPLATE_NAME | VARCHAR2(200) | NO | — | — |
| 6 | DESCRIPTION | VARCHAR2(1000) | YES | — | — |
| 7 | PARAMETERS_JSON | CLOB | YES | — | — |
| 8 | FILTER_TREE_JSON | CLOB | YES | — | — |
| 9 | SORTS_JSON | CLOB | YES | — | — |
| 10 | SELECTED_COLUMNS | CLOB | YES | — | — |
| 11 | COMPATIBILITY_STATUS | VARCHAR2(20) | NO | 'UNKNOWN' | CHECK IN ('UNKNOWN','COMPATIBLE','NEEDS_REVIEW','INVALID') |
| 12 | LAST_CHECKED_AT | TIMESTAMP | YES | — | — |
| 13 | CREATED_AT | TIMESTAMP | NO | SYSDATE | — |
| 14 | UPDATED_AT | TIMESTAMP | NO | SYSDATE | — |

**Indexes:** `IDX_TPL_REPORT_USER` on `(REPORT_ID, USER_ID)`, `IDX_TPL_USER` on `(USER_ID)`

---

### REPORT_FAVORITES

| # | Column | Type | Nullable | Default | Constraints |
|---|--------|------|----------|---------|-------------|
| 1 | FAVORITE_ID | NUMBER | NO | identity | **PK** |
| 2 | REPORT_ID | NUMBER | NO | — | FK → REPORTS(REPORT_ID) |
| 3 | USER_ID | NUMBER | NO | — | FK → USERS(USER_ID) |
| 4 | CREATED_AT | TIMESTAMP | NO | SYSDATE | — |

**Unique:** `(REPORT_ID, USER_ID)`

---

## 6. Execution & Audit

### REPORT_EXECUTIONS

| # | Column | Type | Nullable | Default | Constraints |
|---|--------|------|----------|---------|-------------|
| 1 | EXECUTION_ID | NUMBER | NO | identity | **PK** |
| 2 | REPORT_ID | NUMBER | NO | — | FK → REPORTS(REPORT_ID) |
| 3 | VERSION_ID | NUMBER | NO | — | FK → REPORT_VERSIONS(VERSION_ID) |
| 4 | EXECUTED_BY | NUMBER | YES | — | FK → USERS(USER_ID) |
| 5 | STATUS | VARCHAR2(16) | NO | 'RUNNING' | CHECK IN ('RUNNING','SUCCESS','ERROR','CANCELLED','TIMEOUT') |
| 6 | ROW_COUNT | NUMBER | YES | 0 | — |
| 7 | ELAPSED_MS | NUMBER | YES | — | — |
| 8 | ERROR_MESSAGE | VARCHAR2(1024) | YES | — | — |
| 9 | ERROR_CATEGORY | VARCHAR2(32) | YES | — | — |
| 10 | PARAMETER_SNAPSHOT | CLOB | YES | — | — |
| 11 | SQL_HASH | VARCHAR2(64) | YES | — | — |
| 12 | IS_TRUNCATED | CHAR(1) | NO | 'N' | — |
| 13 | CREATED_AT | DATE | NO | SYSDATE | — |
| 14 | FINISHED_AT | DATE | YES | — | — |

**Indexes:** `IX_RE_REPORT` on `(REPORT_ID, CREATED_AT DESC)`, `IX_RE_EXECUTED_BY` on `(EXECUTED_BY, CREATED_AT DESC)`, `IX_RE_STATUS` on `(STATUS, CREATED_AT DESC)`

---

### AUDIT_EVENTS

| # | Column | Type | Nullable | Default | Constraints |
|---|--------|------|----------|---------|-------------|
| 1 | EVENT_ID | NUMBER | NO | identity | **PK** |
| 2 | OCCURRED_AT | TIMESTAMP | NO | SYSTIMESTAMP | — |
| 3 | EVENT_CATEGORY | VARCHAR2(32) | NO | — | — |
| 4 | EVENT_TYPE | VARCHAR2(64) | NO | — | — |
| 5 | OUTCOME | VARCHAR2(16) | NO | 'SUCCESS' | CHECK IN ('SUCCESS','FAILURE','ERROR') |
| 6 | ACTOR_USER_ID | NUMBER | YES | — | — |
| 7 | ACTOR_USERNAME | VARCHAR2(64) | YES | — | — |
| 8 | TARGET_TYPE | VARCHAR2(64) | YES | — | — |
| 9 | TARGET_ID | VARCHAR2(128) | YES | — | — |
| 10 | TARGET_LABEL | VARCHAR2(256) | YES | — | — |
| 11 | DETAIL_JSON | CLOB | YES | — | — |
| 12 | REQUEST_ID | VARCHAR2(36) | YES | — | — |
| 13 | EXECUTION_ID | VARCHAR2(36) | YES | — | — |
| 14 | IP_ADDRESS | VARCHAR2(45) | YES | — | — |
| 15 | USER_AGENT | VARCHAR2(512) | YES | — | — |

**Event categories:** AUTH, REPORT, EXECUTION, DATASOURCE, TEMPLATE, SYSTEM

**Indexes:** `IX_AUDIT_OCCURRED` on `(OCCURRED_AT DESC)`, `IX_AUDIT_EVENT_TYPE` on `(EVENT_TYPE, OCCURRED_AT)`, `IX_AUDIT_ACTOR` on `(ACTOR_USER_ID, OCCURRED_AT)`, `IX_AUDIT_TARGET` on `(TARGET_TYPE, TARGET_ID)`

---

## 7. Application Settings

### APPLICATION_SETTINGS

| # | Column | Type | Nullable | Default | Constraints |
|---|--------|------|----------|---------|-------------|
| 1 | SETTING_KEY | VARCHAR2(128) | NO | — | **PK** |
| 2 | SETTING_VALUE | VARCHAR2(4000) | YES | — | — |
| 3 | DATATYPE | VARCHAR2(16) | NO | 'STRING' | CHECK IN ('STRING','NUMBER','BOOLEAN','JSON') |
| 4 | DESCRIPTION | VARCHAR2(512) | YES | — | — |
| 5 | IS_ENV_ONLY | CHAR(1) | NO | 'N' | — |
| 6 | UPDATED_AT | DATE | NO | SYSDATE | — |
| 7 | UPDATED_BY | VARCHAR2(64) | YES | — | — |

**Seeded settings (10 rows):**

| SETTING_KEY | SETTING_VALUE | DATATYPE | DESCRIPTION |
|-------------|---------------|----------|-------------|
| default_page_size | 50 | NUMBER | Default page size for grid results |
| max_page_size | 500 | NUMBER | Maximum allowed page size |
| max_rows_grid | 10000 | NUMBER | Maximum rows returned by grid endpoint |
| max_rows_export | 500000 | NUMBER | Maximum rows in Excel export |
| query_timeout_sec | 120 | NUMBER | Default query timeout in seconds |
| export_timeout_sec | 900 | NUMBER | Export timeout in seconds |
| max_concurrent_executions | 10 | NUMBER | Global concurrent execution limit |
| max_output_columns | 60 | NUMBER | Maximum output columns per report |
| max_large_input_values | 50000 | NUMBER | Maximum values in large input sets |
| slow_execution_ms | 10000 | NUMBER | Slow execution warning threshold (ms) |

---

## 8. Global Temporary Tables

### DX_TMP_TEXT

*Global Temporary Table — ON COMMIT PRESERVE ROWS*

| # | Column | Type | Nullable |
|---|--------|------|----------|
| 1 | SESSION_ID | VARCHAR2(64) | NO |
| 2 | VAL | VARCHAR2(4000) | YES |

**Index:** `IDX_TMP_TEXT_SID` on `(SESSION_ID)`

---

### DX_TMP_NUMBER

*Global Temporary Table — ON COMMIT PRESERVE ROWS*

| # | Column | Type | Nullable |
|---|--------|------|----------|
| 1 | SESSION_ID | VARCHAR2(64) | NO |
| 2 | VAL | NUMBER | YES |

**Index:** `IDX_TMP_NUMBER_SID` on `(SESSION_ID)`

---

### DX_TMP_DATE

*Global Temporary Table — ON COMMIT PRESERVE ROWS*

| # | Column | Type | Nullable |
|---|--------|------|----------|
| 1 | SESSION_ID | VARCHAR2(64) | NO |
| 2 | VAL | DATE | YES |

**Index:** `IDX_TMP_DATE_SID` on `(SESSION_ID)`

---

## 9. Triggers

### TRG_RV_IMMUTABLE_AFTER_PUBLISH

- **Table:** REPORT_VERSIONS
- **Timing:** BEFORE UPDATE
- **Purpose:** Prevents modification of report definition columns (`SQL_TEXT`, `ADMIN_BASE_FILTER_JSON`, `VISUAL_DEFINITION_JSON`, `DEFAULT_SORT_JSON`, `ROW_LIMIT`, `TIMEOUT_SECONDS`, `REPORT_MODE`, `SQL_MODE`) once a version reaches PUBLISHED, SUPERSEDED, or ARCHIVED status.
- **Error:** ORA-20001

### TRG_RV_STATUS_IMMUTABLE

- **Table:** REPORT_VERSIONS
- **Timing:** BEFORE UPDATE OF STATUS
- **Purpose:** Enforces the report version state machine:

| Current Status | Allowed Next | Error |
|----------------|--------------|-------|
| DRAFT | TESTING, PUBLISHED, ARCHIVED | — |
| TESTING | DRAFT, PUBLISHED, ARCHIVED | — |
| PUBLISHED | SUPERSEDED, ARCHIVED | ORA-20002 |
| SUPERSEDED | ARCHIVED | ORA-20003 |
| ARCHIVED | (none) | ORA-20004 |

---

## 10. Seed Data Reference

| Seed File | Description |
|-----------|-------------|
| S0001__seed_roles_permissions.sql | 13 permissions, 3 roles, role-permission assignments |
| S0002__seed_settings.sql | 10 application settings |
| S0003__seed_categories.sql | 8 report categories |

**Runtime seeds (via scripts):**

| Script | Description |
|--------|-------------|
| scripts/bootstrap-admin.ts | Creates admin user (admin / Admin@12345678, SYS_ADMIN role) |
| scripts/seed-test-reports.ts | Creates 3 data sources + 20 column metadata rows + 6 reports with columns/filters/parameters (idempotent — cleans previous seed data first) |

---

*DataZen v0.1.0 — 26 tables, 2 triggers, 3 seed files*
