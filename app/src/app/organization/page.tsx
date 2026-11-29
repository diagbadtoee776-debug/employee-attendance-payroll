"use client";

import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/AuthProvider";
import AppShell from "@/components/AppShell";
import { Modal, Notices, first } from "@/components/pay/shared";

type Tab = "departments" | "positions" | "shifts";

// Turn database rule errors into plain language
function friendly(m: string): string {
  if (m.includes("departments_name_key")) return "A department with that name already exists.";
  if (m.includes("positions_title_key")) return "A position with that title already exists.";
  if (m.includes("shifts_name_key")) return "A shift with that name already exists.";
  if (m.includes("foreign key"))
    return "This item is still in use, so it cannot be deleted. Move or remove what depends on it first.";
  if (m.includes("check constraint"))
    return "Check the values: the shift start and end must differ, and grace minutes must be between 0 and 60.";
  if (m.includes("row-level security")) return "You do not have permission to do that.";
  return m;
}

async function deleteRow(table: string, id: number): Promise<string | null> {
  const { data, error } = await supabase.from(table).delete().eq("id", id).select("id");
  if (error) return friendly(error.message);
  if (!data || data.length === 0) return "You do not have permission to delete this item.";
  return null;
}

async function saveRow(
  table: string,
  id: number | null,
  payload: Record<string, unknown>
): Promise<string | null> {
  if (id === null) {
    const { error } = await supabase.from(table).insert(payload);
    return error ? friendly(error.message) : null;
  }
  const { data, error } = await supabase.from(table).update(payload).eq("id", id).select("id");
  if (error) return friendly(error.message);
  if (!data || data.length === 0) return "You do not have permission to change this item.";
  return null;
}

export default function OrganizationPage() {
  const { role } = useAuth();
  const canEdit = role === "admin" || role === "hr";
  const [tab, setTab] = useState<Tab>("departments");

  const tabs: { key: Tab; label: string }[] = [
    { key: "departments", label: "Departments" },
    { key: "positions", label: "Positions" },
    { key: "shifts", label: "Shifts" },
  ];

  return (
    <AppShell title="Organization" subtitle="Departments, positions and shifts used by employee records.">
      <div className="toolbar">
        {tabs.map((t) => (
          <button
            key={t.key}
            className={`btn small ${tab === t.key ? "" : "outline"}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {!canEdit && (
        <p className="cell-sub" style={{ marginBottom: 12 }}>
          You can view this page, but only HR and administrators can change it.
        </p>
      )}

      {tab === "departments" && <DepartmentsTab canEdit={canEdit} />}
      {tab === "positions" && <PositionsTab canEdit={canEdit} />}
      {tab === "shifts" && <ShiftsTab canEdit={canEdit} />}
    </AppShell>
  );
}

/* ---------------- Departments ---------------- */

type Dept = { id: number; name: string; positions: number };
type RawDept = { id: number; name: string; positions: { count: number }[] | null };

function DepartmentsTab({ canEdit }: { canEdit: boolean }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [rows, setRows] = useState<Dept[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState<Dept | "new" | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      const { data, error: err } = await supabase
        .from("departments")
        .select("id, name, positions(count)")
        .order("name");
      if (cancelled) return;
      if (err) {
        setError(err.message);
        setLoaded(true);
        return;
      }
      setRows(
        (data as unknown as RawDept[]).map((d) => ({
          id: d.id,
          name: d.name,
          positions: d.positions?.[0]?.count ?? 0,
        }))
      );
      setError(null);
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, reload]);

  async function remove(d: Dept) {
    if (!window.confirm(`Delete the department "${d.name}"?`)) return;
    setNotice(null);
    const msg = await deleteRow("departments", d.id);
    if (msg) {
      setError(msg);
      return;
    }
    setError(null);
    setNotice("Department deleted.");
    setReload((n) => n + 1);
  }

  return (
    <>
      <Notices notice={notice} error={error} />
      {canEdit && (
        <div className="toolbar">
          <button className="btn" style={{ marginLeft: "auto" }} onClick={() => setEditing("new")}>
            Add department
          </button>
        </div>
      )}
      <div className="card table-wrap">
        {!loaded ? (
          <p className="empty">Loading departments...</p>
        ) : rows.length === 0 ? (
          <p className="empty">No departments yet.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Department</th>
                <th>Positions</th>
                {canEdit && <th aria-label="Actions" />}
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => (
                <tr key={d.id}>
                  <td className="cell-main">{d.name}</td>
                  <td>{d.positions}</td>
                  {canEdit && (
                    <td>
                      <div className="actions">
                        <button className="btn small outline" onClick={() => setEditing(d)}>
                          Edit
                        </button>
                        <button className="btn small danger" onClick={() => remove(d)}>
                          Delete
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {editing && (
        <DeptForm
          initial={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(m) => {
            setEditing(null);
            setError(null);
            setNotice(m);
            setReload((n) => n + 1);
          }}
        />
      )}
    </>
  );
}

function DeptForm({
  initial,
  onClose,
  onSaved,
}: {
  initial: Dept | null;
  onClose: () => void;
  onSaved: (m: string) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    const msg = await saveRow("departments", initial?.id ?? null, { name: name.trim() });
    if (msg) {
      setError(msg);
      setSaving(false);
      return;
    }
    onSaved(initial ? "Department updated." : "Department added.");
  }

  return (
    <Modal title={initial ? "Edit department" : "Add department"} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="dp-name">Name</label>
          <input id="dp-name" className="input" required value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn" disabled={saving}>
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* ---------------- Positions ---------------- */

type Pos = { id: number; title: string; department_id: number; department: string; employees: number };
type RawPos = {
  id: number;
  title: string;
  department_id: number;
  departments: { name: string } | { name: string }[] | null;
  employees: { count: number }[] | null;
};
type Opt = { id: number; label: string };

function PositionsTab({ canEdit }: { canEdit: boolean }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [rows, setRows] = useState<Pos[]>([]);
  const [depts, setDepts] = useState<Opt[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState<Pos | "new" | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      const [p, d] = await Promise.all([
        supabase
          .from("positions")
          .select("id, title, department_id, departments(name), employees(count)")
          .order("title"),
        supabase.from("departments").select("id, name").order("name"),
      ]);
      if (cancelled) return;
      if (p.error) {
        setError(p.error.message);
        setLoaded(true);
        return;
      }
      setRows(
        (p.data as unknown as RawPos[]).map((x) => ({
          id: x.id,
          title: x.title,
          department_id: x.department_id,
          department: first(x.departments)?.name ?? "-",
          employees: x.employees?.[0]?.count ?? 0,
        }))
      );
      setDepts(((d.data ?? []) as unknown as { id: number; name: string }[]).map((x) => ({ id: x.id, label: x.name })));
      setError(null);
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, reload]);

  async function remove(p: Pos) {
    if (!window.confirm(`Delete the position "${p.title}"?`)) return;
    setNotice(null);
    const msg = await deleteRow("positions", p.id);
    if (msg) {
      setError(msg);
      return;
    }
    setError(null);
    setNotice("Position deleted.");
    setReload((n) => n + 1);
  }

  return (
    <>
      <Notices notice={notice} error={error} />
      {canEdit && (
        <div className="toolbar">
          <button
            className="btn"
            style={{ marginLeft: "auto" }}
            disabled={depts.length === 0}
            onClick={() => setEditing("new")}
          >
            Add position
          </button>
        </div>
      )}
      <div className="card table-wrap">
        {!loaded ? (
          <p className="empty">Loading positions...</p>
        ) : rows.length === 0 ? (
          <p className="empty">No positions yet.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Position</th>
                <th>Department</th>
                <th>Employees</th>
                {canEdit && <th aria-label="Actions" />}
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td className="cell-main">{p.title}</td>
                  <td>{p.department}</td>
                  <td>{p.employees}</td>
                  {canEdit && (
                    <td>
                      <div className="actions">
                        <button className="btn small outline" onClick={() => setEditing(p)}>
                          Edit
                        </button>
                        <button className="btn small danger" onClick={() => remove(p)}>
                          Delete
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {editing && (
        <PosForm
          initial={editing === "new" ? null : editing}
          depts={depts}
          onClose={() => setEditing(null)}
          onSaved={(m) => {
            setEditing(null);
            setError(null);
            setNotice(m);
            setReload((n) => n + 1);
          }}
        />
      )}
    </>
  );
}

function PosForm({
  initial,
  depts,
  onClose,
  onSaved,
}: {
  initial: Pos | null;
  depts: Opt[];
  onClose: () => void;
  onSaved: (m: string) => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [deptId, setDeptId] = useState(String(initial?.department_id ?? depts[0]?.id ?? ""));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    const msg = await saveRow("positions", initial?.id ?? null, {
      title: title.trim(),
      department_id: Number(deptId),
    });
    if (msg) {
      setError(msg);
      setSaving(false);
      return;
    }
    onSaved(initial ? "Position updated." : "Position added.");
  }

  return (
    <Modal title={initial ? "Edit position" : "Add position"} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="ps-title">Title</label>
          <input id="ps-title" className="input" required value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="ps-dept">Department</label>
          <select id="ps-dept" className="select" required value={deptId} onChange={(e) => setDeptId(e.target.value)}>
            {depts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </div>
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn" disabled={saving}>
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* ---------------- Shifts ---------------- */

type Shift = { id: number; name: string; start: string; end: string; grace: number; employees: number };
type RawShift = {
  id: number;
  name: string;
  start_time: string;
  end_time: string;
  grace_minutes: number;
  employees: { count: number }[] | null;
};

function ShiftsTab({ canEdit }: { canEdit: boolean }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [rows, setRows] = useState<Shift[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState<Shift | "new" | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      const { data, error: err } = await supabase
        .from("shifts")
        .select("id, name, start_time, end_time, grace_minutes, employees(count)")
        .order("start_time");
      if (cancelled) return;
      if (err) {
        setError(err.message);
        setLoaded(true);
        return;
      }
      setRows(
        (data as unknown as RawShift[]).map((s) => ({
          id: s.id,
          name: s.name,
          start: s.start_time.slice(0, 5),
          end: s.end_time.slice(0, 5),
          grace: s.grace_minutes,
          employees: s.employees?.[0]?.count ?? 0,
        }))
      );
      setError(null);
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, reload]);

  async function remove(s: Shift) {
    if (!window.confirm(`Delete the shift "${s.name}"?`)) return;
    setNotice(null);
    const msg = await deleteRow("shifts", s.id);
    if (msg) {
      setError(msg);
      return;
    }
    setError(null);
    setNotice("Shift deleted.");
    setReload((n) => n + 1);
  }

  return (
    <>
      <Notices notice={notice} error={error} />
      {canEdit && (
        <div className="toolbar">
          <button className="btn" style={{ marginLeft: "auto" }} onClick={() => setEditing("new")}>
            Add shift
          </button>
        </div>
      )}
      <div className="card table-wrap">
        {!loaded ? (
          <p className="empty">Loading shifts...</p>
        ) : rows.length === 0 ? (
          <p className="empty">No shifts yet.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Shift</th>
                <th>Start</th>
                <th>End</th>
                <th>Grace (minutes)</th>
                <th>Employees</th>
                {canEdit && <th aria-label="Actions" />}
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <td className="cell-main">{s.name}</td>
                  <td>{s.start}</td>
                  <td>{s.end}</td>
                  <td>{s.grace}</td>
                  <td>{s.employees}</td>
                  {canEdit && (
                    <td>
                      <div className="actions">
                        <button className="btn small outline" onClick={() => setEditing(s)}>
                          Edit
                        </button>
                        <button className="btn small danger" onClick={() => remove(s)}>
                          Delete
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {editing && (
        <ShiftForm
          initial={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(m) => {
            setEditing(null);
            setError(null);
            setNotice(m);
            setReload((n) => n + 1);
          }}
        />
      )}
    </>
  );
}

function ShiftForm({
  initial,
  onClose,
  onSaved,
}: {
  initial: Shift | null;
  onClose: () => void;
  onSaved: (m: string) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [start, setStart] = useState(initial?.start ?? "08:00");
  const [end, setEnd] = useState(initial?.end ?? "16:00");
  const [grace, setGrace] = useState(String(initial?.grace ?? 10));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    const msg = await saveRow("shifts", initial?.id ?? null, {
      name: name.trim(),
      start_time: start,
      end_time: end,
      grace_minutes: Number(grace),
    });
    if (msg) {
      setError(msg);
      setSaving(false);
      return;
    }
    onSaved(initial ? "Shift updated." : "Shift added.");
  }

  return (
    <Modal title={initial ? "Edit shift" : "Add shift"} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <div className="field full">
            <label htmlFor="sh-name">Name</label>
            <input id="sh-name" className="input" required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="sh-start">Start</label>
            <input id="sh-start" className="input" type="time" required value={start} onChange={(e) => setStart(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="sh-end">End</label>
            <input id="sh-end" className="input" type="time" required value={end} onChange={(e) => setEnd(e.target.value)} />
          </div>
          <div className="field full">
            <label htmlFor="sh-grace">Grace minutes (0 to 60)</label>
            <input
              id="sh-grace"
              className="input"
              type="number"
              min="0"
              max="60"
              required
              value={grace}
              onChange={(e) => setGrace(e.target.value)}
            />
          </div>
        </div>
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn" disabled={saving}>
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </form>
    </Modal>
  );
}