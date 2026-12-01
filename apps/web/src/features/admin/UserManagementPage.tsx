import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

interface UserRow {
  userId: number;
  username: string;
  displayName: string | null;
  email: string | null;
  isActive: boolean;
  authProvider: string;
  lastLoginAt: string | null;
  createdAt: string;
  roles: { roleId: number; roleCode: string; roleName: string }[];
}

interface RoleOption {
  roleId: number;
  roleCode: string;
  roleName: string;
}

interface PagedResult {
  users: UserRow[];
  total: number;
  page: number;
  pageSize: number;
}

export default function UserManagementPage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({ username: "", displayName: "", email: "", password: "", roleIds: [] as number[] });
  const [resetUser, setResetUser] = useState<{ id: number; name: string } | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery<PagedResult>({
    queryKey: ["users", search, page],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), pageSize: "20" });
      if (search) params.set("search", search);
      const res = await api.get(`/api/users?${params}`);
      return res.data as PagedResult;
    },
  });

  const { data: roles } = useQuery<RoleOption[]>({
    queryKey: ["roles"],
    queryFn: async () => {
      const res = await api.get("/api/roles");
      return res.data as RoleOption[];
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post("/api/users", {
        username: createForm.username,
        displayName: createForm.displayName || undefined,
        email: createForm.email || undefined,
        password: createForm.password,
        roleIds: createForm.roleIds.length > 0 ? createForm.roleIds : undefined,
      });
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      setShowCreate(false);
      setCreateForm({ username: "", displayName: "", email: "", password: "", roleIds: [] });
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: async (userId: number) => {
      await api.post(`/api/users/${userId}/deactivate`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
  });

  const activateMutation = useMutation({
    mutationFn: async (userId: number) => {
      await api.post(`/api/users/${userId}/activate`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
  });

  const resetPasswordMutation = useMutation({
    mutationFn: async () => {
      if (!resetUser) return;
      await api.post(`/api/users/${resetUser.id}/set-password`, { password: newPassword });
    },
    onSuccess: () => {
      setResetUser(null);
      setNewPassword("");
    },
  });

  const toggleRole = (roleId: number) => {
    setCreateForm((f) => ({
      ...f,
      roleIds: f.roleIds.includes(roleId) ? f.roleIds.filter((r) => r !== roleId) : [...f.roleIds, roleId],
    }));
  };

  return (
    <div className="p-8 max-w-6xl mx-auto font-body">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-3xl font-bold font-heading text-ink-primary sketch-underline pb-2">User Management</h1>
        <button
          onClick={() => setShowCreate(true)}
          className="btn btn-primary"
        >
          Add User
        </button>
      </div>

      <div className="mb-6">
        <input
          type="text"
          placeholder="Search users..."
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          className="sketch-input w-full px-4 py-2 text-md"
        />
      </div>

      {/* Create User Modal */}
      {showCreate && (
        <div className="modal-backdrop">
          <div className="bg-surface-paper border-2 border-sketch-border-divider rounded-xl p-6 w-full max-w-md shadow-card">
            <h2 className="text-xl font-bold font-heading mb-4 text-ink-primary">Add User</h2>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-bold text-ink-secondary mb-1">Username *</label>
                <input
                  type="text"
                  value={createForm.username}
                  onChange={(e) => setCreateForm((f) => ({ ...f, username: e.target.value }))}
                  className="sketch-input w-full px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-ink-secondary mb-1">Display Name</label>
                <input
                  type="text"
                  value={createForm.displayName}
                  onChange={(e) => setCreateForm((f) => ({ ...f, displayName: e.target.value }))}
                  className="sketch-input w-full px-3 py-2 text-md"
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-ink-secondary mb-1">Email</label>
                <input
                  type="email"
                  value={createForm.email}
                  onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))}
                  className="sketch-input w-full px-3 py-2 text-md"
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-ink-secondary mb-1">Password * (min 8 chars)</label>
                <input
                  type="password"
                  value={createForm.password}
                  onChange={(e) => setCreateForm((f) => ({ ...f, password: e.target.value }))}
                  className="sketch-input w-full px-3 py-2 text-md"
                />
              </div>
              {roles && roles.length > 0 && (
                <div>
                  <label className="block text-sm font-bold text-ink-secondary mb-2">Roles</label>
                  <div className="space-y-2 bg-surface-raised border-2 border-sketch-border-light p-3 rounded-md max-h-40 overflow-y-auto">
                    {roles.map((r) => (
                      <label key={r.roleId} className="flex items-center gap-3 cursor-pointer px-2 py-1 rounded hover:bg-surface-hover">
                        <input
                          type="checkbox"
                          checked={createForm.roleIds.includes(r.roleId)}
                          onChange={() => toggleRole(r.roleId)}
                          className="sketch-checkbox"
                        />
                        <span className="text-md font-bold">{r.roleName}</span>
                        <span className="text-xs font-mono text-ink-tertiary">({r.roleCode})</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => setShowCreate(false)}
                className="btn btn-secondary"
              >
                Cancel
              </button>
              <button
                onClick={() => createMutation.mutate()}
                disabled={!createForm.username || !createForm.password || createMutation.isPending}
                className="btn btn-primary"
              >
                {createMutation.isPending ? "Creating..." : "Create"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetUser && (
        <div className="modal-backdrop">
          <div className="bg-surface-paper border-2 border-sketch-border-divider rounded-xl p-6 w-full max-w-sm shadow-card">
            <h2 className="text-xl font-bold font-heading mb-2 text-ink-primary">Reset Password</h2>
            <p className="text-md text-ink-secondary mb-6 font-body">For user <strong className="text-ink-primary">{resetUser.name}</strong></p>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (min 8 chars)"
              className="sketch-input w-full px-3 py-2 text-md"
            />
            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => { setResetUser(null); setNewPassword(""); }}
                className="btn btn-secondary"
              >
                Cancel
              </button>
              <button
                onClick={() => resetPasswordMutation.mutate()}
                disabled={newPassword.length < 8 || resetPasswordMutation.isPending}
                className="btn btn-success"
              >
                {resetPasswordMutation.isPending ? "Saving..." : "Reset"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Users Table */}
      {isLoading ? (
        <div className="bg-surface-paper rounded-xl p-6 border-2 border-sketch-border-divider">
          <div className="animate-pulse space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-16 bg-surface-raised rounded-md border-2 border-sketch-border-light" />
            ))}
          </div>
        </div>
      ) : (
        <div className="bg-surface-paper rounded-xl border-2 border-sketch-border-divider overflow-hidden shadow-card">
          <table className="sketch-table w-full text-md">
            <thead>
              <tr className="bg-surface-raised border-b-2 border-sketch-border-divider">
                <th className="text-left px-4 py-3 font-bold">Username</th>
                <th className="text-left px-4 py-3 font-bold">Display Name</th>
                <th className="text-left px-4 py-3 font-bold">Email</th>
                <th className="text-left px-4 py-3 font-bold">Roles</th>
                <th className="text-left px-4 py-3 font-bold">Status</th>
                <th className="text-left px-4 py-3 font-bold">Last Login</th>
                <th className="text-right px-4 py-3 font-bold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {(data?.users ?? []).map((u) => (
                <tr key={u.userId} className="border-b-2 border-sketch-border-light hover:bg-surface-hover">
                  <td className="px-4 py-3 font-mono font-bold text-sm text-ink-primary">{u.username}</td>
                  <td className="px-4 py-3 font-bold">{u.displayName || "—"}</td>
                  <td className="px-4 py-3 text-ink-secondary">{u.email || "—"}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      {(u.roles ?? []).map((r) => (
                        <span key={r.roleId} className="sketch-tag font-mono text-xs">
                          {r.roleName}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-md text-xs font-bold border-2 ${
                      u.isActive 
                        ? "bg-status-success-bg border-[rgba(46,139,87,0.25)] text-status-success" 
                        : "bg-status-error-bg border-[rgba(192,57,43,0.25)] text-status-error"
                    }`}>
                      {u.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm font-bold text-ink-tertiary">
                    {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleDateString() : "—"}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => setResetUser({ id: u.userId, name: u.username })}
                        className="btn btn-sketch btn-sm"
                      >
                        Reset Pwd
                      </button>
                       {u.isActive ? (
                        <button
                          onClick={() => deactivateMutation.mutate(u.userId)}
                          className="btn btn-danger btn-sm w-24"
                        >
                          Deactivate
                        </button>
                      ) : (
                        <button
                          onClick={() => activateMutation.mutate(u.userId)}
                          className="btn btn-success-frosted btn-sm w-24"
                        >
                          Activate
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {(!data?.users || data.users.length === 0) && (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-md font-bold text-ink-tertiary bg-surface-paper">
                    No users found
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {data && data.total > data.pageSize && (
        <div className="flex justify-between items-center mt-6 text-sm font-bold text-ink-secondary">
          <span>Showing {((data.page - 1) * data.pageSize) + 1}–{Math.min(data.page * data.pageSize, data.total)} of {data.total}</span>
          <div className="flex gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="page-box !w-auto px-4"
            >
              Previous
            </button>
            <button
              onClick={() => setPage((p) => p + 1)}
              disabled={page * data.pageSize >= data.total}
              className="page-box !w-auto px-4"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
