"use client";

import * as React from "react";

interface StaffRow {
  id: string;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
  createdAt: string;
}

interface AuditLogRow {
  id: string;
  actorEmail: string | null;
  actorRole: string | null;
  action: string;
  entityType: string;
  summary: string;
  createdAt: string;
}

export function AdminStaffAuditPanel({
  canManageStaff,
  canReadAudit,
}: {
  canManageStaff: boolean;
  canReadAudit: boolean;
}) {
  const [staff, setStaff] = React.useState<StaffRow[]>([]);
  const [logs, setLogs] = React.useState<AuditLogRow[]>([]);
  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [role, setRole] = React.useState("order_manager");
  const [notice, setNotice] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    const [sRes, lRes] = await Promise.all([
      canManageStaff ? fetch("/api/admin/staff", { cache: "no-store" }) : Promise.resolve(null),
      canReadAudit ? fetch("/api/admin/audit-logs", { cache: "no-store" }) : Promise.resolve(null),
    ]);
    if (sRes?.ok) {
      const data = await sRes.json();
      setStaff(data.staff ?? []);
    }
    if (lRes?.ok) {
      const data = await lRes.json();
      setLogs(data.logs ?? []);
    }
  }, [canManageStaff, canReadAudit]);

  React.useEffect(() => {
    let active = true;
    Promise.all([
      canManageStaff
        ? fetch("/api/admin/staff", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
      canReadAudit
        ? fetch("/api/admin/audit-logs", { cache: "no-store" }).then((r) =>
            r.ok ? r.json() : null,
          )
        : Promise.resolve(null),
    ])
      .then(([sData, lData]) => {
        if (!active) return;
        if (sData) setStaff(sData.staff ?? []);
        if (lData) setLogs(lData.logs ?? []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [canManageStaff, canReadAudit]);

  const handleCreateStaff = async (event: React.FormEvent) => {
    event.preventDefault();
    setNotice(null);
    const res = await fetch("/api/admin/staff", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fullName, email, password, role }),
    });
    const data = await res.json();
    if (!res.ok) {
      setNotice(data.error || "Could not create staff member.");
      return;
    }
    setFullName("");
    setEmail("");
    setPassword("");
    setNotice(`Created ${data.staff.email} (${data.staff.role}).`);
    await load();
  };

  const toggleStaffActive = async (row: StaffRow) => {
    const res = await fetch("/api/admin/staff", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: row.id, isActive: !row.isActive }),
    });
    const data = await res.json();
    if (!res.ok) {
      setNotice(data.error || "Could not update staff.");
      return;
    }
    await load();
  };

  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-2xl font-medium tracking-tight">Staff, Roles & Audit Trail</h1>
        <p className="mt-1 text-xs text-muted-foreground">
          Role-based server authorization protects every admin action and records an immutable log.
        </p>
      </div>

      {notice && (
        <p className="rounded-xl border border-border bg-muted/50 px-4 py-2.5 text-xs">{notice}</p>
      )}

      {canManageStaff && (
        <section className="space-y-4">
          <form
            onSubmit={handleCreateStaff}
            className="grid gap-3 rounded-2xl border border-border p-5 sm:grid-cols-5"
          >
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Staff full name"
              className="h-9 rounded-lg border border-border bg-background px-3 text-xs"
            />
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="staff@drip4.store"
              className="h-9 rounded-lg border border-border bg-background px-3 text-xs"
            />
            <input
              required
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (8+ chars)"
              className="h-9 rounded-lg border border-border bg-background px-3 text-xs"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
            >
              <option value="order_manager">Order Manager</option>
              <option value="inventory_staff">Inventory Staff</option>
              <option value="store_manager">Store Manager</option>
              <option value="admin">Admin</option>
            </select>
            <button
              type="submit"
              className="h-9 rounded-full bg-foreground px-4 text-xs font-medium text-background"
            >
              Add staff
            </button>
          </form>

          <div className="overflow-x-auto rounded-2xl border border-border">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/35 text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Staff Member</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {staff.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium">{s.fullName}</p>
                      <p className="text-xs text-muted-foreground">{s.email}</p>
                    </td>
                    <td className="px-4 py-3 text-xs capitalize">{s.role.replace("_", " ")}</td>
                    <td className="px-4 py-3 text-xs">
                      {s.isActive ? "Active" : "Suspended"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {s.role !== "owner" && (
                        <button
                          type="button"
                          onClick={() => void toggleStaffActive(s)}
                          className="rounded-full border border-border px-3 py-1 text-xs hover:bg-muted"
                        >
                          {s.isActive ? "Suspend" : "Activate"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {canReadAudit && (
        <section className="space-y-3">
          <h2 className="text-base font-medium">Audit Logs</h2>
          <div className="overflow-x-auto rounded-2xl border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/35 text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5">Timestamp</th>
                  <th className="px-4 py-2.5">Actor</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-muted-foreground">
                      No audit events recorded yet.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-2.5 tabular-nums text-muted-foreground">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5">
                        {log.actorEmail ?? "system"} ({log.actorRole ?? "auto"})
                      </td>
                      <td className="px-4 py-2.5 font-medium">{log.action}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">{log.summary}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
