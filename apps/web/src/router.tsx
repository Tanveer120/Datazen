import { Routes, Route, Navigate } from "react-router-dom";
import { RequireAuth, RequirePermission } from "./components/RouteGuards";
import AppLayout from "./components/AppLayout";
import LoginPage from "./features/auth/LoginPage";
import DashboardPage from "./features/dashboard/DashboardPage";
import ReportsPage from "./features/reports/ReportsPage";
import DataSourcesPage from "./features/datasources/DataSourcesPage";
import SqlBuilderPage from "./features/builder-sql/SqlBuilderPage";
import VisualBuilderPage from "./features/builder-visual/VisualBuilderPage";
import ReportRunnerPage from "./features/runner/ReportRunnerPage";
import TemplateLibraryPage from "./features/templates/TemplateLibraryPage";
import AuditLogPage from "./features/admin/AuditLogPage";
import UserManagementPage from "./features/admin/UserManagementPage";
import AdminDashboardPage from "./features/admin/AdminDashboardPage";
import BuilderSelectPage from "./features/reports/BuilderSelectPage";

export default function AppRouter() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/reports/templates" element={<TemplateLibraryPage />} />
          <Route path="/reports/:reportId/run" element={<ReportRunnerPage />} />
          <Route element={<RequirePermission permission="datasource.manage" />}>
            <Route path="/data-sources" element={<DataSourcesPage />} />
          </Route>
          <Route element={<RequirePermission permission="report.create" />}>
            <Route path="/reports/new" element={<BuilderSelectPage />} />
            <Route path="/reports/:reportId/build-sql" element={<SqlBuilderPage />} />
            <Route path="/reports/:reportId/build-visual" element={<VisualBuilderPage />} />
          </Route>
          <Route element={<RequirePermission permission="role.manage" />}>
            <Route path="/admin" element={<AdminDashboardPage />} />
            <Route path="/admin/audit" element={<AuditLogPage />} />
            <Route path="/admin/users" element={<UserManagementPage />} />
          </Route>
        </Route>
      </Route>
    </Routes>
  );
}
