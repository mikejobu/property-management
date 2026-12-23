// Property Management — an original, self-hostable property management app.
// React + TypeScript client; all data flows through typed server actions.

import { useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim, fileToBase64 } from "@hatch/space-sdk/client";
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CalendarDays,
  Download,
  FileText,
  Home,
  LayoutDashboard,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  Users,
  Wallet,
  Wrench,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";

const FIELDS = actionFields<typeof Actions>();

type State = ApiResponse<typeof api, "getState">;
type Kind =
  | "owner" | "property" | "unit" | "tenant" | "lease" | "vendor"
  | "transaction" | "workOrder" | "application" | "document" | "task";
type Row = Record<string, string | number | null> & { id: number };
type Section =
  | "dashboard" | "properties" | "tenants" | "money" | "maintenance"
  | "people" | "calendar" | "documents" | "reports" | "takeover";

const money = (cents: number) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const monthOf = (iso: string) => iso.slice(0, 7);
const prettyDate = (iso: string) => {
  if (!iso) return "—";
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};
const daysUntil = (iso: string) => {
  if (!iso) return Infinity;
  const ms = new Date(`${iso}T00:00:00`).getTime() - new Date(`${todayISO()}T00:00:00`).getTime();
  return Math.round(ms / 86_400_000);
};

function download(filename: string, content: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
function toCsv(rows: (string | number)[][]): string {
  return rows
    .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
    .join("\n");
}

// ---------- form field definitions ----------
type FieldType = "text" | "textarea" | "number" | "money" | "date" | "select" | "ref" | "checkbox";
interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  options?: string[];
  ref?: "properties" | "units" | "tenants" | "vendors" | "owners";
  required?: boolean;
  placeholder?: string;
  default?: string;
}
const F = (key: string, label: string, type: FieldType = "text", extra: Partial<FieldDef> = {}): FieldDef => ({
  key, label, type, ...extra,
});

const FORM_FIELDS: Record<Kind, FieldDef[]> = {
  owner: [
    F("name", "Owner name", "text", { required: true }),
    F("email", "Email"), F("phone", "Phone"),
    F("sharePercent", "Ownership share %", "number"),
    F("notes", "Notes", "textarea"),
  ],
  property: [
    F("name", "Property name", "text", { required: true, placeholder: "e.g. Maple Street duplex" }),
    F("address", "Street address"), F("city", "City"), F("state", "State"), F("zip", "ZIP"),
    F("type", "Type", "select", { options: ["Single family", "Duplex", "Multifamily", "Condo", "Commercial", "HOA / community", "Other"] }),
    F("ownerId", "Owner", "ref", { ref: "owners" }),
    F("notes", "Notes", "textarea"),
  ],
  unit: [
    F("propertyId", "Property", "ref", { ref: "properties", required: true }),
    F("label", "Unit label", "text", { required: true, placeholder: "e.g. Unit A, 101, Main house" }),
    F("beds", "Beds", "number"), F("baths", "Baths", "number"), F("sqft", "Sq ft", "number"),
    F("rentCents", "Monthly rent", "money"), F("depositCents", "Deposit", "money"),
    F("status", "Status", "select", { options: ["occupied", "vacant", "listed", "maintenance"], default: "vacant" }),
    F("notes", "Notes", "textarea"),
  ],
  tenant: [
    F("name", "Tenant name", "text", { required: true }),
    F("email", "Email"), F("phone", "Phone"),
    F("unitId", "Unit", "ref", { ref: "units" }),
    F("status", "Status", "select", { options: ["current", "applicant", "past"] }),
    F("emergencyContact", "Emergency contact"),
    F("notes", "Notes", "textarea"),
  ],
  lease: [
    F("tenantId", "Tenant", "ref", { ref: "tenants", required: true }),
    F("unitId", "Unit", "ref", { ref: "units", required: true }),
    F("startDate", "Start date", "date"), F("endDate", "End date", "date"),
    F("rentCents", "Monthly rent", "money"), F("depositCents", "Deposit held", "money"),
    F("dueDay", "Rent due day of month", "number"), F("lateFeeCents", "Late fee", "money"),
    F("status", "Status", "select", { options: ["active", "pending", "expired", "terminated"] }),
    F("notes", "Notes", "textarea"),
  ],
  vendor: [
    F("name", "Vendor name", "text", { required: true }),
    F("trade", "Trade", "text", { placeholder: "Plumbing, HVAC, landscaping…" }),
    F("email", "Email"), F("phone", "Phone"), F("notes", "Notes", "textarea"),
  ],
  transaction: [
    F("kind", "Type", "select", { options: ["charge", "payment", "expense", "bill", "owner_contribution", "owner_draw"] }),
    F("category", "Category", "select", {
      options: ["Rent", "Late fee", "Deposit", "Utilities", "Repairs", "Maintenance", "Insurance", "Taxes", "Mortgage", "Management fee", "Landscaping", "Cleaning", "Supplies", "Other"],
    }),
    F("amountCents", "Amount", "money", { required: true }),
    F("date", "Date", "date"),
    F("status", "Status", "select", { options: ["paid", "unpaid", "partial"] }),
    F("method", "Method", "select", { options: ["", "ACH", "Card", "Cash", "Check", "Zelle", "Venmo", "Other"] }),
    F("propertyId", "Property", "ref", { ref: "properties" }),
    F("unitId", "Unit", "ref", { ref: "units" }),
    F("tenantId", "Tenant", "ref", { ref: "tenants" }),
    F("vendorId", "Vendor", "ref", { ref: "vendors" }),
    F("ownerId", "Owner", "ref", { ref: "owners" }),
    F("memo", "Memo", "textarea"),
  ],
  workOrder: [
    F("title", "Title", "text", { required: true, placeholder: "e.g. Kitchen sink leaking" }),
    F("category", "Category", "select", { options: ["General", "Plumbing", "Electrical", "HVAC", "Appliance", "Roof", "Pest", "Landscaping", "Cleaning", "Other"] }),
    F("priority", "Priority", "select", { options: ["low", "normal", "high", "urgent"], default: "normal" }),
    F("status", "Status", "select", { options: ["open", "assigned", "in_progress", "on_hold", "completed", "cancelled"] }),
    F("propertyId", "Property", "ref", { ref: "properties" }),
    F("unitId", "Unit", "ref", { ref: "units" }),
    F("tenantId", "Reported by tenant", "ref", { ref: "tenants" }),
    F("vendorId", "Assigned vendor", "ref", { ref: "vendors" }),
    F("costCents", "Cost", "money"), F("dueDate", "Due date", "date"),
    F("description", "Description", "textarea"),
  ],
  application: [
    F("name", "Applicant name", "text", { required: true }),
    F("email", "Email"), F("phone", "Phone"),
    F("unitId", "Unit applied for", "ref", { ref: "units" }),
    F("status", "Status", "select", { options: ["new", "screening", "approved", "denied", "withdrawn"] }),
    F("monthlyIncomeCents", "Monthly income", "money"),
    F("moveInDate", "Desired move-in", "date"),
    F("notes", "Notes", "textarea"),
  ],
  document: [
    F("title", "Title", "text", { required: true }),
    F("kind", "Kind", "select", { options: ["Lease", "Notice", "Inspection", "Invoice", "Insurance", "Photo", "Note", "Other"] }),
    F("propertyId", "Property", "ref", { ref: "properties" }),
    F("tenantId", "Tenant", "ref", { ref: "tenants" }),
    F("date", "Date", "date"), F("notes", "Notes", "textarea"),
  ],
  task: [
    F("title", "Title", "text", { required: true }),
    F("kind", "Kind", "select", { options: ["Task", "Reminder", "Inspection", "Lease renewal", "Rent due", "Maintenance", "Other"] }),
    F("date", "Date", "date"),
    F("propertyId", "Property", "ref", { ref: "properties" }),
    F("tenantId", "Tenant", "ref", { ref: "tenants" }),
    F("done", "Done", "checkbox"),
    F("notes", "Notes", "textarea"),
  ],
};
const KIND_LABEL: Record<Kind, string> = {
  owner: "owner", property: "property", unit: "unit", tenant: "tenant", lease: "lease",
  vendor: "vendor", transaction: "transaction", workOrder: "work order",
  application: "application", document: "document", task: "task",
};

const NAV: { id: Section; label: string; icon: ReactNode }[] = [
  { id: "dashboard", label: "Dashboard", icon: <LayoutDashboard size={16} /> },
  { id: "properties", label: "Properties", icon: <Building2 size={16} /> },
  { id: "tenants", label: "Tenants & leases", icon: <Users size={16} /> },
  { id: "money", label: "Money", icon: <Wallet size={16} /> },
  { id: "maintenance", label: "Maintenance", icon: <Wrench size={16} /> },
  { id: "people", label: "Vendors & owners", icon: <Home size={16} /> },
  { id: "calendar", label: "Calendar", icon: <CalendarDays size={16} /> },
  { id: "documents", label: "Documents", icon: <FileText size={16} /> },
  { id: "reports", label: "Reports", icon: <BarChart3 size={16} /> },
  { id: "takeover", label: "Export & takeover", icon: <Download size={16} /> },
];

export function App() {
  const queryClient = useQueryClient();
  const state = useQuery({ queryKey: ["state"], queryFn: () => api.getState({}) });
  const [section, setSection] = useState<Section>("dashboard");
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<{ kind: Kind; id: number | null; values: Record<string, string> } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ kind: Kind; id: number; label: string } | null>(null);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const save = useMutation({
    mutationFn: (args: { kind: Kind; id: number | null; data: Record<string, string | number | boolean | null> }) =>
      api.saveRecord(args),
    onSuccess: () => { setEditing(null); setNotice("Saved."); invalidate(); },
    onError: (e) => setNotice(`Couldn't save: ${e instanceof Error ? e.message : String(e)}`),
  });
  const del = useMutation({
    mutationFn: (args: { kind: Kind; id: number }) => api.deleteRecord(args),
    onSuccess: () => { setConfirmDelete(null); setNotice("Deleted."); invalidate(); },
    onError: (e) => setNotice(`Couldn't delete: ${e instanceof Error ? e.message : String(e)}`),
  });
  const genCharges = useMutation({
    mutationFn: () => api.generateRentCharges({ month: monthOf(todayISO()) }),
    onSuccess: (r) => { setNotice(r.created ? `Created ${r.created} rent charge${r.created === 1 ? "" : "s"} for this month.` : "No new rent charges — active leases are already charged for this month."); invalidate(); },
    onError: (e) => setNotice(`Couldn't generate charges: ${e instanceof Error ? e.message : String(e)}`),
  });

  const data = state.data;

  const helpers = useMemo(() => {
    const d = data;
    const nameOf = (rows: { id: number }[] | undefined, id: number | null | undefined, pick: (r: never) => string) => {
      if (!d || id == null) return "—";
      const row = rows?.find((r) => r.id === id);
      return row ? pick(row as never) : "—";
    };
    return {
      propertyName: (id: number | null | undefined) => nameOf(d?.properties, id, (p: State["properties"][number]) => p.name),
      unitName: (id: number | null | undefined) =>
        nameOf(d?.units, id, (u: State["units"][number]) => {
          const p = d?.properties.find((x) => x.id === u.propertyId);
          return p ? `${p.name} · ${u.label}` : u.label;
        }),
      tenantName: (id: number | null | undefined) => nameOf(d?.tenants, id, (t: State["tenants"][number]) => t.name),
      vendorName: (id: number | null | undefined) => nameOf(d?.vendors, id, (v: State["vendors"][number]) => v.name),
      ownerName: (id: number | null | undefined) => nameOf(d?.owners, id, (o: State["owners"][number]) => o.name),
    };
  }, [data]);

  const openForm = (kind: Kind, row?: Row, prefill: Record<string, string> = {}) => {
    const values: Record<string, string> = {};
    for (const f of FORM_FIELDS[kind]) {
      const raw = row ? row[f.key] : undefined;
      if (raw == null) values[f.key] = f.type === "select" ? (f.default ?? f.options?.[0] ?? "") : "";
      else if (f.type === "money") values[f.key] = String(Number(raw) / 100);
      else values[f.key] = String(raw);
    }
    if (!row && kind === "transaction") values.date = todayISO();
    if (!row && kind === "task") values.date = todayISO();
    Object.assign(values, prefill);
    setEditing({ kind, id: row?.id ?? null, values });
  };

  const submitForm = () => {
    if (!editing) return;
    const out: Record<string, string | number | boolean | null> = {};
    for (const f of FORM_FIELDS[editing.kind]) {
      const v = (editing.values[f.key] ?? "").trim();
      if (f.required && !v) { setNotice(`${f.label} is required.`); return; }
      if ((f.type === "money" || f.type === "number") && !v) continue; // server default applies
      else if (f.type === "money") out[f.key] = Math.round((parseFloat(v) || 0) * 100);
      else if (f.type === "number") out[f.key] = parseFloat(v) || 0;
      else if (f.type === "ref") out[f.key] = v ? Number(v) : null;
      else if (f.type === "checkbox") out[f.key] = v === "1" ? 1 : 0;
      else out[f.key] = v;
    }
    // Preserve document file link when editing a document record.
    if (editing.kind === "document" && editing.id && data) {
      const doc = data.documents.find((x) => x.id === editing.id);
      if (doc) { out.blobKey = doc.blobKey; out.fileName = doc.fileName; out.mimeType = doc.mimeType; }
    }
    save.mutate({ kind: editing.kind, id: editing.id, data: out });
  };

  const refOptions = (ref: FieldDef["ref"]): { id: number; label: string }[] => {
    if (!data || !ref) return [];
    switch (ref) {
      case "properties": return data.properties.map((p) => ({ id: p.id, label: p.name }));
      case "units": return data.units.map((u) => ({ id: u.id, label: helpers.unitName(u.id) }));
      case "tenants": return data.tenants.map((t) => ({ id: t.id, label: t.name }));
      case "vendors": return data.vendors.map((v) => ({ id: v.id, label: v.name }));
      case "owners": return data.owners.map((o) => ({ id: o.id, label: o.name }));
    }
  };

  const matches = (text: string) => !search.trim() || text.toLowerCase().includes(search.trim().toLowerCase());

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto max-w-6xl px-4 pb-16">
        <header className="pt-5 pb-3">
          <h1 className="font-display text-3xl font-semibold">Property Management</h1>
          <p className="mt-1 text-sm text-[var(--dim)]">
            Properties, tenants, rent, maintenance, and books — in one place, and yours to take anywhere.
          </p>
        </header>

        <nav aria-label="Sections" className="flex flex-wrap gap-2 py-2">
          {NAV.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => { setSection(n.id); setSearch(""); }}
              aria-pressed={section === n.id}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium ${
                section === n.id
                  ? "bg-[var(--accent)] text-[var(--on-accent)]"
                  : "bg-[var(--surface)] text-[var(--text)] border border-[var(--border)]"
              }`}
            >
              {n.icon}{n.label}
            </button>
          ))}
        </nav>

        {section !== "dashboard" && section !== "takeover" && (
          <div className="relative my-3 max-w-md">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
            <input
              aria-label="Search this section"
              placeholder="Search…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] py-2 pl-9 pr-3 text-sm"
            />
          </div>
        )}

        {notice && (
          <div role="status" className="my-3 flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm">
            <span>{notice}</span>
            <button type="button" aria-label="Dismiss notice" onClick={() => setNotice("")} className="p-1"><X size={16} /></button>
          </div>
        )}

        {state.isPending && <p className="py-10 text-center text-[var(--dim)]">Loading your portfolio…</p>}
        {state.error && <p className="py-10 text-center text-[var(--danger)]">Couldn't load: {String(state.error)}</p>}

        {data && section === "dashboard" && (
          <Dashboard data={data} helpers={helpers} go={setSection} openForm={openForm}
            onGenerateCharges={() => genCharges.mutate()} generating={genCharges.isPending} />
        )}
        {data && section === "properties" && (
          <Properties data={data} helpers={helpers} matches={matches} openForm={openForm}
            askDelete={(kind, id, label) => setConfirmDelete({ kind, id, label })} />
        )}
        {data && section === "tenants" && (
          <Tenants data={data} helpers={helpers} matches={matches} openForm={openForm}
            askDelete={(kind, id, label) => setConfirmDelete({ kind, id, label })} />
        )}
        {data && section === "money" && (
          <Money data={data} helpers={helpers} matches={matches} openForm={openForm}
            askDelete={(kind, id, label) => setConfirmDelete({ kind, id, label })}
            onGenerateCharges={() => genCharges.mutate()} generating={genCharges.isPending} />
        )}
        {data && section === "maintenance" && (
          <Maintenance data={data} helpers={helpers} matches={matches} openForm={openForm}
            askDelete={(kind, id, label) => setConfirmDelete({ kind, id, label })} />
        )}
        {data && section === "people" && (
          <People data={data} helpers={helpers} matches={matches} openForm={openForm}
            askDelete={(kind, id, label) => setConfirmDelete({ kind, id, label })} />
        )}
        {data && section === "calendar" && (
          <CalendarSection data={data} helpers={helpers} matches={matches} openForm={openForm}
            askDelete={(kind, id, label) => setConfirmDelete({ kind, id, label })}
            toggle={(t) => save.mutate({ kind: "task", id: t.id, data: { ...t, done: t.done ? 0 : 1 } })} />
        )}
        {data && section === "documents" && (
          <Documents data={data} helpers={helpers} matches={matches} openForm={openForm}
            askDelete={(kind, id, label) => setConfirmDelete({ kind, id, label })}
            setNotice={setNotice} invalidate={invalidate} />
        )}
        {data && section === "reports" && <Reports data={data} helpers={helpers} />}
        {data && section === "takeover" && (
          <Takeover data={data} setNotice={setNotice} invalidate={invalidate} />
        )}
      </main>

      {editing && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center" role="dialog" aria-modal="true"
          aria-label={`${editing.id ? "Edit" : "Add"} ${KIND_LABEL[editing.kind]}`}>
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-[var(--surface)] p-5 pb-safe sm:rounded-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-xl font-semibold capitalize">
                {editing.id ? "Edit" : "Add"} {KIND_LABEL[editing.kind]}
              </h2>
              <button type="button" aria-label="Close form" onClick={() => setEditing(null)} className="p-1"><X size={20} /></button>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); submitForm(); }} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {FORM_FIELDS[editing.kind].map((f) => (
                <label key={f.key} className={`block text-sm ${f.type === "textarea" ? "sm:col-span-2" : ""}`}>
                  <span className="mb-1 block font-medium">{f.label}{f.required ? " *" : ""}</span>
                  {f.type === "textarea" ? (
                    <textarea aria-label={f.label} rows={3} value={editing.values[f.key] ?? ""}
                      onChange={(e) => setEditing({ ...editing, values: { ...editing.values, [f.key]: e.target.value } })}
                      className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2" />
                  ) : f.type === "select" ? (
                    <select aria-label={f.label} value={editing.values[f.key] ?? ""}
                      onChange={(e) => setEditing({ ...editing, values: { ...editing.values, [f.key]: e.target.value } })}
                      className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 capitalize">
                      {(f.options ?? []).map((o) => <option key={o} value={o}>{o === "" ? "—" : o.replace(/_/g, " ")}</option>)}
                    </select>
                  ) : f.type === "ref" ? (
                    <select aria-label={f.label} value={editing.values[f.key] ?? ""}
                      onChange={(e) => setEditing({ ...editing, values: { ...editing.values, [f.key]: e.target.value } })}
                      className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2">
                      <option value="">— none —</option>
                      {refOptions(f.ref).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                    </select>
                  ) : f.type === "checkbox" ? (
                    <input aria-label={f.label} type="checkbox" checked={editing.values[f.key] === "1"}
                      onChange={(e) => setEditing({ ...editing, values: { ...editing.values, [f.key]: e.target.checked ? "1" : "0" } })}
                      className="h-5 w-5 accent-[var(--accent)]" />
                  ) : (
                    <input aria-label={f.label}
                      type={f.type === "date" ? "date" : f.type === "number" || f.type === "money" ? "number" : "text"}
                      step={f.type === "money" ? "0.01" : f.type === "number" ? "any" : undefined}
                      min={f.type === "money" || f.type === "number" ? "0" : undefined}
                      placeholder={f.placeholder}
                      value={editing.values[f.key] ?? ""}
                      onChange={(e) => setEditing({ ...editing, values: { ...editing.values, [f.key]: e.target.value } })}
                      className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2" />
                  )}
                </label>
              ))}
              <div className="sticky bottom-0 flex gap-2 bg-[var(--surface)] py-2 sm:col-span-2">
                <button type="submit" disabled={save.isPending}
                  className="flex-1 rounded-lg bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-60">
                  {save.isPending ? "Saving…" : "Save"}
                </button>
                <button type="button" onClick={() => setEditing(null)}
                  className="rounded-lg border border-[var(--border)] px-4 py-2.5 font-medium">Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 px-4" role="dialog" aria-modal="true" aria-label="Confirm delete">
          <div className="w-full max-w-sm rounded-2xl bg-[var(--surface)] p-5">
            <h2 className="font-display text-lg font-semibold">Delete {confirmDelete.label}?</h2>
            <p className="mt-1 text-sm text-[var(--dim)]">This can't be undone. Related records that point at it will keep their history but lose the link label.</p>
            <div className="mt-4 flex gap-2">
              <button type="button" disabled={del.isPending}
                onClick={() => del.mutate({ kind: confirmDelete.kind, id: confirmDelete.id })}
                className="flex-1 rounded-lg bg-[var(--danger)] px-4 py-2.5 font-semibold text-white disabled:opacity-60">
                Delete
              </button>
              <button type="button" onClick={() => setConfirmDelete(null)}
                className="flex-1 rounded-lg border border-[var(--border)] px-4 py-2.5 font-medium">Keep it</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- shared bits ----------
type Helpers = {
  propertyName: (id: number | null | undefined) => string;
  unitName: (id: number | null | undefined) => string;
  tenantName: (id: number | null | undefined) => string;
  vendorName: (id: number | null | undefined) => string;
  ownerName: (id: number | null | undefined) => string;
};
type OpenForm = (kind: Kind, row?: Row, prefill?: Record<string, string>) => void;
type AskDelete = (kind: Kind, id: number, label: string) => void;

function SectionHead({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="mt-6 mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-display text-xl font-semibold">{title}</h2>
      {action}
    </div>
  );
}
function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className="flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-[var(--on-accent)]">
      <Plus size={16} /> {label}
    </button>
  );
}
function RowActions({ label, onEdit, onDelete }: { label: string; onEdit: () => void; onDelete: () => void }) {
  return (
    <span className="flex shrink-0 gap-1">
      <button type="button" aria-label={`Edit ${label}`} onClick={onEdit}
        className="rounded-md border border-[var(--border)] p-2"><Pencil size={15} /></button>
      <button type="button" aria-label={`Delete ${label}`} onClick={onDelete}
        className="rounded-md border border-[var(--border)] p-2 text-[var(--danger)]"><Trash2 size={15} /></button>
    </span>
  );
}
function Pill({ text, tone }: { text: string; tone?: "warn" | "danger" | "good" }) {
  const cls = tone === "danger"
    ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"
    : tone === "warn"
      ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
      : tone === "good"
        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
        : "bg-[var(--surface-alt)] text-[var(--dim)]";
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${cls}`}>{text.replace(/_/g, " ")}</span>;
}
function Empty({ text, action }: { text: string; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-4 py-8 text-center">
      <p className="text-sm text-[var(--dim)]">{text}</p>
      {action && <div className="mt-3 flex justify-center">{action}</div>}
    </div>
  );
}
function Card({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">{children}</div>;
}

// ---------- dashboard ----------
function tenantBalance(data: State, tenantId: number): number {
  let bal = 0;
  for (const t of data.transactions) {
    if (t.tenantId !== tenantId) continue;
    if (t.kind === "charge") bal += t.amountCents;
    if (t.kind === "payment") bal -= t.amountCents;
  }
  return bal;
}

function Dashboard({ data, helpers, go, openForm, onGenerateCharges, generating }: {
  data: State; helpers: Helpers; go: (s: Section) => void; openForm: OpenForm;
  onGenerateCharges: () => void; generating: boolean;
}) {
  const month = monthOf(todayISO());
  const rentDue = data.transactions.filter((t) => t.kind === "charge" && t.category === "Rent" && monthOf(t.date) === month)
    .reduce((s, t) => s + t.amountCents, 0);
  const rentCollected = data.transactions.filter((t) => t.kind === "payment" && monthOf(t.date) === month)
    .reduce((s, t) => s + t.amountCents, 0);
  const overdue = data.transactions.filter((t) => t.kind === "charge" && t.status !== "paid" && t.date && t.date < todayISO());
  const overdueTotal = overdue.reduce((s, t) => s + t.amountCents, 0);
  const occupied = data.units.filter((u) => u.status === "occupied").length;
  const occupancy = data.units.length ? Math.round((occupied / data.units.length) * 100) : 0;
  const openOrders = data.workOrders.filter((w) => !["completed", "cancelled"].includes(w.status));
  const expiring = data.leases.filter((l) => l.status === "active" && daysUntil(l.endDate) >= 0 && daysUntil(l.endDate) <= 60);
  const vacant = data.units.filter((u) => u.status === "vacant" || u.status === "listed");
  const dueTasks = data.tasks.filter((t) => !t.done && t.date && daysUntil(t.date) <= 7);
  const monthlyRentRoll = data.leases.filter((l) => l.status === "active").reduce((s, l) => s + l.rentCents, 0);

  const chart = useMemo(() => {
    const out: { month: string; income: number; expenses: number }[] = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const label = d.toLocaleDateString("en-US", { month: "short" });
      let income = 0, expenses = 0;
      for (const t of data.transactions) {
        if (monthOf(t.date) !== key) continue;
        if (t.kind === "payment" || t.kind === "owner_contribution") income += t.amountCents;
        if (t.kind === "expense" || (t.kind === "bill" && t.status === "paid") || t.kind === "owner_draw") expenses += t.amountCents;
      }
      out.push({ month: label, income: income / 100, expenses: expenses / 100 });
    }
    return out;
  }, [data]);

  const kpis = [
    { label: "Rent collected this month", value: money(rentCollected), sub: rentDue ? `of ${money(rentDue)} charged` : "no charges yet this month" },
    { label: "Overdue charges", value: money(overdueTotal), sub: `${overdue.length} unpaid past due`, danger: overdueTotal > 0 },
    { label: "Occupancy", value: data.units.length ? `${occupancy}%` : "—", sub: `${occupied} of ${data.units.length} units occupied` },
    { label: "Open work orders", value: String(openOrders.length), sub: `${openOrders.filter((w) => w.priority === "urgent" || w.priority === "high").length} high priority` },
    { label: "Monthly rent roll", value: money(monthlyRentRoll), sub: `${data.leases.filter((l) => l.status === "active").length} active leases` },
    { label: "Properties", value: String(data.properties.length), sub: `${data.tenants.filter((t) => t.status === "current").length} current tenants` },
  ];

  if (data.properties.length === 0) {
    return (
      <div className="mt-6">
        <Empty
          text="Welcome in. Add your first property, then its units, tenants, and leases — rent, maintenance, and the books build from there."
          action={<AddButton label="Add your first property" onClick={() => openForm("property")} />}
        />
      </div>
    );
  }

  return (
    <div>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
        {kpis.map((k) => (
          <Card key={k.label}>
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">{k.label}</p>
            <p className={`mt-1 text-2xl font-bold ${k.danger ? "text-[var(--danger)]" : ""}`}>{k.value}</p>
            <p className="text-xs text-[var(--dim)]">{k.sub}</p>
          </Card>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <AddButton label="Record payment" onClick={() => openForm("transaction", undefined, { kind: "payment", category: "Rent", status: "paid" })} />
        <button type="button" onClick={onGenerateCharges} disabled={generating}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-semibold disabled:opacity-60">
          {generating ? "Generating…" : "Generate this month's rent charges"}
        </button>
        <button type="button" onClick={() => openForm("workOrder")}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-semibold">
          New work order
        </button>
      </div>

      <SectionHead title="Needs attention" />
      {overdue.length === 0 && expiring.length === 0 && openOrders.length === 0 && vacant.length === 0 && dueTasks.length === 0 ? (
        <Empty text="All clear — nothing overdue, expiring, vacant, or waiting on maintenance." />
      ) : (
        <div className="space-y-2">
          {overdue.slice(0, 8).map((t) => (
            <button key={`o${t.id}`} type="button" onClick={() => go("money")}
              className="flex w-full items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-left">
              <AlertTriangle size={18} className="shrink-0 text-[var(--danger)]" />
              <span className="min-w-0 flex-1 text-sm">
                <strong>{helpers.tenantName(t.tenantId)}</strong> owes {money(t.amountCents)} — {t.category}, due {prettyDate(t.date)}
              </span>
              <Pill text="overdue" tone="danger" />
            </button>
          ))}
          {expiring.map((l) => (
            <button key={`l${l.id}`} type="button" onClick={() => go("tenants")}
              className="flex w-full items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-left">
              <CalendarDays size={18} className="shrink-0 text-[var(--warn)]" />
              <span className="min-w-0 flex-1 text-sm">
                Lease for <strong>{helpers.tenantName(l.tenantId)}</strong> ({helpers.unitName(l.unitId)}) ends {prettyDate(l.endDate)} — {daysUntil(l.endDate)} days
              </span>
              <Pill text="renewal" tone="warn" />
            </button>
          ))}
          {openOrders.filter((w) => w.priority === "urgent" || w.priority === "high").slice(0, 5).map((w) => (
            <button key={`w${w.id}`} type="button" onClick={() => go("maintenance")}
              className="flex w-full items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-left">
              <Wrench size={18} className="shrink-0 text-[var(--warn)]" />
              <span className="min-w-0 flex-1 text-sm"><strong>{w.title}</strong> — {helpers.unitName(w.unitId)}</span>
              <Pill text={w.priority} tone={w.priority === "urgent" ? "danger" : "warn"} />
            </button>
          ))}
          {vacant.slice(0, 5).map((u) => (
            <button key={`v${u.id}`} type="button" onClick={() => go("properties")}
              className="flex w-full items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-left">
              <Home size={18} className="shrink-0 text-[var(--dim)]" />
              <span className="min-w-0 flex-1 text-sm"><strong>{helpers.unitName(u.id)}</strong> is {u.status} — {money(u.rentCents)}/mo</span>
              <Pill text={u.status} />
            </button>
          ))}
          {dueTasks.slice(0, 5).map((t) => (
            <button key={`t${t.id}`} type="button" onClick={() => go("calendar")}
              className="flex w-full items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-left">
              <CalendarDays size={18} className="shrink-0 text-[var(--accent)]" />
              <span className="min-w-0 flex-1 text-sm"><strong>{t.title}</strong> — {prettyDate(t.date)}</span>
              <Pill text={t.kind} />
            </button>
          ))}
        </div>
      )}

      <SectionHead title="Income vs expenses — last 6 months" />
      <Card>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chart}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="month" fontSize={12} />
              <YAxis fontSize={12} tickFormatter={(v: number) => `$${v.toLocaleString()}`} />
              <Tooltip formatter={(v) => money(Math.round(Number(v ?? 0) * 100))} />
              <Legend />
              <Bar dataKey="income" name="Income" fill="#0f766e" radius={[4, 4, 0, 0]} />
              <Bar dataKey="expenses" name="Expenses" fill="#d97706" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </div>
  );
}

// ---------- properties & units ----------
function Properties({ data, helpers, matches, openForm, askDelete }: {
  data: State; helpers: Helpers; matches: (t: string) => boolean; openForm: OpenForm; askDelete: AskDelete;
}) {
  const props = data.properties.filter((p) => matches(`${p.name} ${p.address} ${p.city}`));
  return (
    <div>
      <SectionHead title="Properties" action={<AddButton label="Add property" onClick={() => openForm("property")} />} />
      {props.length === 0 && <Empty text="No properties yet." action={<AddButton label="Add property" onClick={() => openForm("property")} />} />}
      <div className="space-y-4">
        {props.map((p) => {
          const units = data.units.filter((u) => u.propertyId === p.id);
          const income = data.transactions.filter((t) => t.propertyId === p.id && t.kind === "payment").reduce((s, t) => s + t.amountCents, 0);
          const expenses = data.transactions.filter((t) => t.propertyId === p.id && (t.kind === "expense" || (t.kind === "bill" && t.status === "paid"))).reduce((s, t) => s + t.amountCents, 0);
          return (
            <Card key={p.id}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-semibold">{p.name}</h3>
                  <p className="text-sm text-[var(--dim)]">
                    {[p.address, p.city, p.state, p.zip].filter(Boolean).join(", ") || "No address"} · {p.type}
                    {p.ownerId ? ` · Owner: ${helpers.ownerName(p.ownerId)}` : ""}
                  </p>
                  <p className="mt-1 text-sm">
                    Collected {money(income)} · Expenses {money(expenses)} · Net <strong>{money(income - expenses)}</strong>
                  </p>
                  {p.notes && <p className="mt-1 text-sm text-[var(--dim)]">{p.notes}</p>}
                </div>
                <RowActions label={p.name} onEdit={() => openForm("property", p as unknown as Row)}
                  onDelete={() => askDelete("property", p.id, p.name)} />
              </div>
              <div className="mt-3 space-y-2">
                {units.map((u) => {
                  const lease = data.leases.find((l) => l.unitId === u.id && l.status === "active");
                  return (
                    <div key={u.id} className="flex items-center gap-3 rounded-lg bg-[var(--bg)] px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold">{u.label} <Pill text={u.status} tone={u.status === "occupied" ? "good" : u.status === "maintenance" ? "warn" : undefined} /></p>
                        <p className="text-xs text-[var(--dim)]">
                          {u.beds} bd · {u.baths} ba{u.sqft ? ` · ${u.sqft.toLocaleString()} sq ft` : ""} · {money(u.rentCents)}/mo · deposit {money(u.depositCents)}
                          {lease ? ` · ${helpers.tenantName(lease.tenantId)} until ${prettyDate(lease.endDate)}` : ""}
                        </p>
                      </div>
                      <RowActions label={u.label} onEdit={() => openForm("unit", u as unknown as Row)}
                        onDelete={() => askDelete("unit", u.id, u.label)} />
                    </div>
                  );
                })}
                <button type="button" onClick={() => openForm("unit", undefined, { propertyId: String(p.id) })}
                  className="flex items-center gap-1 text-sm font-semibold text-[var(--accent)]">
                  <Plus size={15} /> Add unit
                </button>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

// ---------- tenants & leases ----------
function Tenants({ data, helpers, matches, openForm, askDelete }: {
  data: State; helpers: Helpers; matches: (t: string) => boolean; openForm: OpenForm; askDelete: AskDelete;
}) {
  const tenants = data.tenants.filter((t) => matches(`${t.name} ${t.email} ${t.phone}`));
  const leases = data.leases.filter((l) => matches(`${helpers.tenantName(l.tenantId)} ${helpers.unitName(l.unitId)}`));
  const applications = data.applications.filter((a) => matches(`${a.name} ${a.email}`));
  return (
    <div>
      <SectionHead title="Tenants" action={<AddButton label="Add tenant" onClick={() => openForm("tenant")} />} />
      {tenants.length === 0 && <Empty text="No tenants yet." />}
      <div className="grid gap-3 sm:grid-cols-2">
        {tenants.map((t) => {
          const bal = tenantBalance(data, t.id);
          return (
            <Card key={t.id}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-semibold">{t.name} <Pill text={t.status} tone={t.status === "current" ? "good" : undefined} /></h3>
                  <p className="text-sm text-[var(--dim)]">{helpers.unitName(t.unitId)}</p>
                  <p className="text-sm text-[var(--dim)]">
                    {t.email && <a className="underline" href={`mailto:${t.email}`}>{t.email}</a>}
                    {t.email && t.phone ? " · " : ""}
                    {t.phone && <a className="underline" href={`tel:${t.phone}`}>{t.phone}</a>}
                  </p>
                  <p className={`mt-1 text-sm font-semibold ${bal > 0 ? "text-[var(--danger)]" : ""}`}>
                    Balance: {bal > 0 ? `${money(bal)} owed` : bal < 0 ? `${money(-bal)} credit` : "paid up"}
                  </p>
                  {t.emergencyContact && <p className="text-xs text-[var(--dim)]">Emergency: {t.emergencyContact}</p>}
                  {t.notes && <p className="text-xs text-[var(--dim)]">{t.notes}</p>}
                </div>
                <RowActions label={t.name} onEdit={() => openForm("tenant", t as unknown as Row)}
                  onDelete={() => askDelete("tenant", t.id, t.name)} />
              </div>
              <button type="button"
                onClick={() => openForm("transaction", undefined, { kind: "payment", category: "Rent", status: "paid", tenantId: String(t.id), unitId: t.unitId ? String(t.unitId) : "" })}
                className="mt-2 text-sm font-semibold text-[var(--accent)]">
                Record payment
              </button>
            </Card>
          );
        })}
      </div>

      <SectionHead title="Leases" action={<AddButton label="Add lease" onClick={() => openForm("lease")} />} />
      {leases.length === 0 && <Empty text="No leases yet. A lease ties a tenant to a unit and drives rent charges." />}
      <div className="space-y-2">
        {leases.map((l) => (
          <Card key={l.id}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold">{helpers.tenantName(l.tenantId)} — {helpers.unitName(l.unitId)} <Pill text={l.status} tone={l.status === "active" ? "good" : undefined} /></p>
                <p className="text-sm text-[var(--dim)]">
                  {prettyDate(l.startDate)} → {prettyDate(l.endDate)}
                  {l.status === "active" && l.endDate ? ` (${daysUntil(l.endDate)} days left)` : ""} · {money(l.rentCents)}/mo due day {l.dueDay}
                  · deposit {money(l.depositCents)} · late fee {money(l.lateFeeCents)}
                </p>
                {l.notes && <p className="text-xs text-[var(--dim)]">{l.notes}</p>}
              </div>
              <RowActions label={`lease for ${helpers.tenantName(l.tenantId)}`} onEdit={() => openForm("lease", l as unknown as Row)}
                onDelete={() => askDelete("lease", l.id, "this lease")} />
            </div>
          </Card>
        ))}
      </div>

      <SectionHead title="Applications & leasing pipeline" action={<AddButton label="Add application" onClick={() => openForm("application")} />} />
      {applications.length === 0 && <Empty text="No applications. Track prospects here; mark units as “listed” to show them as available." />}
      <div className="space-y-2">
        {applications.map((a) => (
          <Card key={a.id}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold">{a.name} <Pill text={a.status} tone={a.status === "approved" ? "good" : a.status === "denied" ? "danger" : undefined} /></p>
                <p className="text-sm text-[var(--dim)]">
                  {helpers.unitName(a.unitId)} · income {money(a.monthlyIncomeCents)}/mo · move-in {prettyDate(a.moveInDate)}
                  {a.email ? ` · ${a.email}` : ""}{a.phone ? ` · ${a.phone}` : ""}
                </p>
                {a.notes && <p className="text-xs text-[var(--dim)]">{a.notes}</p>}
              </div>
              <RowActions label={a.name} onEdit={() => openForm("application", a as unknown as Row)}
                onDelete={() => askDelete("application", a.id, a.name)} />
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

// ---------- money: ledger + accounting ----------
function Money({ data, helpers, matches, openForm, askDelete, onGenerateCharges, generating }: {
  data: State; helpers: Helpers; matches: (t: string) => boolean; openForm: OpenForm; askDelete: AskDelete;
  onGenerateCharges: () => void; generating: boolean;
}) {
  const [kindFilter, setKindFilter] = useState("all");
  const txns = [...data.transactions].reverse().filter((t) =>
    (kindFilter === "all" || t.kind === kindFilter) &&
    matches(`${t.category} ${t.memo} ${helpers.tenantName(t.tenantId)} ${helpers.propertyName(t.propertyId)} ${helpers.vendorName(t.vendorId)}`));
  const sum = (pred: (t: State["transactions"][number]) => boolean) =>
    data.transactions.filter(pred).reduce((s, t) => s + t.amountCents, 0);
  const collected = sum((t) => t.kind === "payment");
  const charged = sum((t) => t.kind === "charge");
  const expenses = sum((t) => t.kind === "expense" || (t.kind === "bill" && t.status === "paid"));
  const billsDue = sum((t) => t.kind === "bill" && t.status !== "paid");
  const ownerIn = sum((t) => t.kind === "owner_contribution");
  const ownerOut = sum((t) => t.kind === "owner_draw");

  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of data.transactions) {
      if (t.kind === "expense" || (t.kind === "bill" && t.status === "paid")) {
        map.set(t.category || "Other", (map.get(t.category || "Other") ?? 0) + t.amountCents);
      }
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [data]);

  return (
    <div>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Collected (all time)", value: money(collected) },
          { label: "Outstanding tenant balance", value: money(charged - collected), danger: charged - collected > 0 },
          { label: "Expenses paid", value: money(expenses) },
          { label: "Bills still due", value: money(billsDue), danger: billsDue > 0 },
          { label: "Net operating", value: money(collected - expenses) },
          { label: "Owner contributions", value: money(ownerIn) },
          { label: "Owner draws", value: money(ownerOut) },
          { label: "Cash position", value: money(collected + ownerIn - expenses - ownerOut) },
        ].map((k) => (
          <Card key={k.label}>
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">{k.label}</p>
            <p className={`mt-1 text-xl font-bold ${k.danger ? "text-[var(--danger)]" : ""}`}>{k.value}</p>
          </Card>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <AddButton label="Record payment" onClick={() => openForm("transaction", undefined, { kind: "payment", category: "Rent", status: "paid" })} />
        <button type="button" onClick={() => openForm("transaction", undefined, { kind: "charge", category: "Rent", status: "unpaid" })}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-semibold">Add charge</button>
        <button type="button" onClick={() => openForm("transaction", undefined, { kind: "expense", status: "paid" })}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-semibold">Add expense</button>
        <button type="button" onClick={() => openForm("transaction", undefined, { kind: "bill", status: "unpaid" })}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-semibold">Add bill</button>
        <button type="button" onClick={onGenerateCharges} disabled={generating}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-semibold disabled:opacity-60">
          {generating ? "Generating…" : "Generate this month's rent charges"}
        </button>
        <button type="button"
          onClick={() => download("ledger.csv", toCsv([
            ["Date", "Type", "Category", "Amount", "Status", "Method", "Property", "Unit", "Tenant", "Vendor", "Owner", "Memo"],
            ...data.transactions.map((t) => [t.date, t.kind, t.category, (t.amountCents / 100).toFixed(2), t.status, t.method,
              helpers.propertyName(t.propertyId), helpers.unitName(t.unitId), helpers.tenantName(t.tenantId),
              helpers.vendorName(t.vendorId), helpers.ownerName(t.ownerId), t.memo]),
          ]), "text/csv")}
          className="flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-semibold">
          <Download size={15} /> Ledger CSV
        </button>
      </div>

      {byCategory.length > 0 && (
        <>
          <SectionHead title="Expenses by category" />
          <Card>
            <ul className="space-y-1 text-sm">
              {byCategory.map(([cat, amt]) => (
                <li key={cat} className="flex justify-between"><span>{cat}</span><strong>{money(amt)}</strong></li>
              ))}
            </ul>
          </Card>
        </>
      )}

      <SectionHead title="Ledger" action={
        <select aria-label="Filter by transaction type" value={kindFilter} onChange={(e) => setKindFilter(e.target.value)}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm capitalize">
          <option value="all">All types</option>
          {["charge", "payment", "expense", "bill", "owner_contribution", "owner_draw"].map((k) => (
            <option key={k} value={k}>{k.replace(/_/g, " ")}</option>
          ))}
        </select>
      } />
      {txns.length === 0 && <Empty text="No transactions yet. Generate rent charges from active leases, or record a payment to get started." />}
      <div className="space-y-2">
        {txns.map((t) => {
          const overdue = t.kind === "charge" && t.status !== "paid" && t.date && t.date < todayISO();
          const who = t.tenantId ? helpers.tenantName(t.tenantId)
            : t.vendorId ? helpers.vendorName(t.vendorId)
            : t.ownerId ? helpers.ownerName(t.ownerId) : helpers.propertyName(t.propertyId);
          return (
            <Card key={t.id}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold capitalize">
                    {t.kind.replace(/_/g, " ")} · {t.category} · {money(t.amountCents)}{" "}
                    <Pill text={overdue ? "overdue" : t.status} tone={overdue ? "danger" : t.status === "paid" ? "good" : "warn"} />
                  </p>
                  <p className="text-xs text-[var(--dim)]">
                    {prettyDate(t.date)} · {who}
                    {t.unitId ? ` · ${helpers.unitName(t.unitId)}` : ""}
                    {t.method ? ` · ${t.method}` : ""}
                    {t.memo ? ` · ${t.memo}` : ""}
                  </p>
                </div>
                <RowActions label={`${t.kind} ${money(t.amountCents)}`} onEdit={() => openForm("transaction", t as unknown as Row)}
                  onDelete={() => askDelete("transaction", t.id, "this transaction")} />
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

// ---------- maintenance ----------
function Maintenance({ data, helpers, matches, openForm, askDelete }: {
  data: State; helpers: Helpers; matches: (t: string) => boolean; openForm: OpenForm; askDelete: AskDelete;
}) {
  const [statusFilter, setStatusFilter] = useState("open");
  const orders = data.workOrders.filter((w) =>
    (statusFilter === "all" || (statusFilter === "open" ? !["completed", "cancelled"].includes(w.status) : w.status === statusFilter)) &&
    matches(`${w.title} ${w.category} ${helpers.unitName(w.unitId)} ${helpers.vendorName(w.vendorId)}`));
  const openCost = data.workOrders.filter((w) => !["completed", "cancelled"].includes(w.status)).reduce((s, w) => s + w.costCents, 0);
  return (
    <div>
      <SectionHead title="Work orders" action={<AddButton label="New work order" onClick={() => openForm("workOrder")} />} />
      <p className="mb-3 text-sm text-[var(--dim)]">
        {data.workOrders.filter((w) => !["completed", "cancelled"].includes(w.status)).length} open · estimated open cost {money(openCost)}
      </p>
      <div className="mb-3 flex flex-wrap gap-2">
        {["open", "all", "assigned", "in_progress", "on_hold", "completed"].map((s) => (
          <button key={s} type="button" onClick={() => setStatusFilter(s)} aria-pressed={statusFilter === s}
            className={`rounded-full px-3 py-1.5 text-sm font-medium capitalize ${
              statusFilter === s ? "bg-[var(--accent)] text-[var(--on-accent)]" : "border border-[var(--border)] bg-[var(--surface)]"}`}>
            {s.replace(/_/g, " ")}
          </button>
        ))}
      </div>
      {orders.length === 0 && <Empty text="No work orders here. Tenants' repair requests and your own jobs live on this board." />}
      <div className="space-y-2">
        {orders.map((w) => (
          <Card key={w.id}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold">{w.title}{" "}
                  <Pill text={w.priority} tone={w.priority === "urgent" ? "danger" : w.priority === "high" ? "warn" : undefined} />{" "}
                  <Pill text={w.status} tone={w.status === "completed" ? "good" : undefined} />
                </p>
                <p className="text-sm text-[var(--dim)]">
                  {w.category} · {helpers.unitName(w.unitId) !== "—" ? helpers.unitName(w.unitId) : helpers.propertyName(w.propertyId)}
                  {w.vendorId ? ` · ${helpers.vendorName(w.vendorId)}` : " · unassigned"}
                  {w.tenantId ? ` · reported by ${helpers.tenantName(w.tenantId)}` : ""}
                  {w.dueDate ? ` · due ${prettyDate(w.dueDate)}` : ""}
                  {w.costCents ? ` · ${money(w.costCents)}` : ""}
                </p>
                {w.description && <p className="text-sm text-[var(--dim)]">{w.description}</p>}
              </div>
              <RowActions label={w.title} onEdit={() => openForm("workOrder", w as unknown as Row)}
                onDelete={() => askDelete("workOrder", w.id, w.title)} />
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

// ---------- vendors & owners ----------
function People({ data, helpers, matches, openForm, askDelete }: {
  data: State; helpers: Helpers; matches: (t: string) => boolean; openForm: OpenForm; askDelete: AskDelete;
}) {
  const vendors = data.vendors.filter((v) => matches(`${v.name} ${v.trade}`));
  const owners = data.owners.filter((o) => matches(o.name));
  return (
    <div>
      <SectionHead title="Vendors" action={<AddButton label="Add vendor" onClick={() => openForm("vendor")} />} />
      {vendors.length === 0 && <Empty text="No vendors yet — plumbers, electricians, cleaners, landscapers." />}
      <div className="grid gap-3 sm:grid-cols-2">
        {vendors.map((v) => {
          const jobs = data.workOrders.filter((w) => w.vendorId === v.id);
          const billed = data.transactions.filter((t) => t.vendorId === v.id && (t.kind === "bill" || t.kind === "expense"))
            .reduce((s, t) => s + t.amountCents, 0);
          return (
            <Card key={v.id}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold">{v.name}</h3>
                  <p className="text-sm text-[var(--dim)]">{v.trade || "General"}</p>
                  <p className="text-sm text-[var(--dim)]">
                    {v.email && <a className="underline" href={`mailto:${v.email}`}>{v.email}</a>}
                    {v.email && v.phone ? " · " : ""}
                    {v.phone && <a className="underline" href={`tel:${v.phone}`}>{v.phone}</a>}
                  </p>
                  <p className="mt-1 text-xs text-[var(--dim)]">{jobs.length} work orders · {money(billed)} billed</p>
                  {v.notes && <p className="text-xs text-[var(--dim)]">{v.notes}</p>}
                </div>
                <RowActions label={v.name} onEdit={() => openForm("vendor", v as unknown as Row)}
                  onDelete={() => askDelete("vendor", v.id, v.name)} />
              </div>
            </Card>
          );
        })}
      </div>

      <SectionHead title="Owners" action={<AddButton label="Add owner" onClick={() => openForm("owner")} />} />
      {owners.length === 0 && <Empty text="No owners yet. Add owners to track contributions, draws, and per-owner statements in Reports." />}
      <div className="grid gap-3 sm:grid-cols-2">
        {owners.map((o) => {
          const props = data.properties.filter((p) => p.ownerId === o.id);
          const contrib = data.transactions.filter((t) => t.ownerId === o.id && t.kind === "owner_contribution").reduce((s, t) => s + t.amountCents, 0);
          const draws = data.transactions.filter((t) => t.ownerId === o.id && t.kind === "owner_draw").reduce((s, t) => s + t.amountCents, 0);
          return (
            <Card key={o.id}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold">{o.name} <Pill text={`${o.sharePercent}% share`} /></h3>
                  <p className="text-sm text-[var(--dim)]">{props.length ? props.map((p) => p.name).join(", ") : "No properties assigned"}</p>
                  <p className="text-sm text-[var(--dim)]">{[o.email, o.phone].filter(Boolean).join(" · ")}</p>
                  <p className="mt-1 text-xs text-[var(--dim)]">Contributions {money(contrib)} · Draws {money(draws)}</p>
                  {o.notes && <p className="text-xs text-[var(--dim)]">{o.notes}</p>}
                </div>
                <RowActions label={o.name} onEdit={() => openForm("owner", o as unknown as Row)}
                  onDelete={() => askDelete("owner", o.id, o.name)} />
              </div>
              <div className="mt-2 flex gap-3">
                <button type="button" className="text-sm font-semibold text-[var(--accent)]"
                  onClick={() => openForm("transaction", undefined, { kind: "owner_contribution", category: "Other", status: "paid", ownerId: String(o.id) })}>
                  Record contribution
                </button>
                <button type="button" className="text-sm font-semibold text-[var(--accent)]"
                  onClick={() => openForm("transaction", undefined, { kind: "owner_draw", category: "Other", status: "paid", ownerId: String(o.id) })}>
                  Record draw
                </button>
              </div>
            </Card>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-[var(--dim)]">Owner statements are under Reports. {helpers.ownerName(null) === "—" ? "" : ""}</p>
    </div>
  );
}

// ---------- calendar / tasks ----------
function CalendarSection({ data, helpers, matches, openForm, askDelete, toggle }: {
  data: State; helpers: Helpers; matches: (t: string) => boolean; openForm: OpenForm; askDelete: AskDelete;
  toggle: (t: State["tasks"][number]) => void;
}) {
  const tasks = data.tasks.filter((t) => matches(`${t.title} ${t.kind}`));
  const upcoming = tasks.filter((t) => !t.done);
  const done = tasks.filter((t) => t.done);
  const leaseEvents = data.leases.filter((l) => l.status === "active" && l.endDate)
    .map((l) => ({ id: `lease-${l.id}`, date: l.endDate, label: `Lease ends — ${helpers.tenantName(l.tenantId)} (${helpers.unitName(l.unitId)})` }))
    .filter((e) => daysUntil(e.date) >= -30);
  return (
    <div>
      <SectionHead title="Calendar & reminders" action={<AddButton label="Add task / reminder" onClick={() => openForm("task")} />} />
      {upcoming.length === 0 && leaseEvents.length === 0 && (
        <Empty text="Nothing scheduled. Add inspections, renewals, and reminders; lease end dates show up here automatically." />
      )}
      <div className="space-y-2">
        {upcoming.map((t) => (
          <Card key={t.id}>
            <div className="flex items-start gap-3">
              <input type="checkbox" aria-label={`Mark done: ${t.title}`} checked={false} onChange={() => toggle(t)}
                className="mt-1 h-5 w-5 accent-[var(--accent)]" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{t.title} <Pill text={t.kind} tone={t.date && daysUntil(t.date) < 0 ? "danger" : t.date && daysUntil(t.date) <= 7 ? "warn" : undefined} /></p>
                <p className="text-sm text-[var(--dim)]">
                  {prettyDate(t.date)}
                  {t.propertyId ? ` · ${helpers.propertyName(t.propertyId)}` : ""}
                  {t.tenantId ? ` · ${helpers.tenantName(t.tenantId)}` : ""}
                </p>
                {t.notes && <p className="text-xs text-[var(--dim)]">{t.notes}</p>}
              </div>
              <RowActions label={t.title} onEdit={() => openForm("task", t as unknown as Row)}
                onDelete={() => askDelete("task", t.id, t.title)} />
            </div>
          </Card>
        ))}
        {leaseEvents.map((e) => (
          <Card key={e.id}>
            <p className="text-sm"><CalendarDays size={15} className="mr-1 inline text-[var(--warn)]" />
              <strong>{prettyDate(e.date)}</strong> — {e.label}</p>
          </Card>
        ))}
      </div>
      {done.length > 0 && (
        <>
          <SectionHead title="Completed" />
          <div className="space-y-2 opacity-70">
            {done.map((t) => (
              <Card key={t.id}>
                <div className="flex items-start gap-3">
                  <input type="checkbox" aria-label={`Mark not done: ${t.title}`} checked onChange={() => toggle(t)}
                    className="mt-1 h-5 w-5 accent-[var(--accent)]" />
                  <p className="flex-1 text-sm line-through">{t.title} — {prettyDate(t.date)}</p>
                  <RowActions label={t.title} onEdit={() => openForm("task", t as unknown as Row)}
                    onDelete={() => askDelete("task", t.id, t.title)} />
                </div>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ---------- documents ----------
function Documents({ data, helpers, matches, openForm, askDelete, setNotice, invalidate }: {
  data: State; helpers: Helpers; matches: (t: string) => boolean; openForm: OpenForm; askDelete: AskDelete;
  setNotice: (s: string) => void; invalidate: () => void;
}) {
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("Lease");
  const [propertyId, setPropertyId] = useState("");
  const [tenantId, setTenantId] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const docs = data.documents.filter((d) => matches(`${d.title} ${d.kind} ${d.fileName}`));

  const upload = useMutation({
    mutationFn: async (file: File | null) => {
      let dataBase64: string | null = null;
      if (file) {
        dataBase64 = (await fileToBase64(file)).dataBase64;
      }
      return api.uploadDocument({
        title: title.trim() || file?.name || "Untitled document",
        kind,
        propertyId: propertyId ? Number(propertyId) : null,
        tenantId: tenantId ? Number(tenantId) : null,
        date: todayISO(),
        notes: "",
        fileName: file?.name ?? "",
        mimeType: file?.type ?? "",
        dataBase64,
      });
    },
    onSuccess: () => { setTitle(""); if (fileRef.current) fileRef.current.value = ""; setNotice("Document saved."); invalidate(); },
    onError: (e) => setNotice(`Couldn't save document: ${e instanceof Error ? e.message : String(e)}`),
  });

  const openFile = async (id: number) => {
    try {
      const { url } = await api.getDocumentUrl({ id });
      if (url) window.open(url, "_blank");
      else setNotice("That document has no attached file.");
    } catch (e) {
      setNotice(`Couldn't open file: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <div>
      <SectionHead title="Documents & notes" />
      <Card>
        <h3 className="mb-3 font-semibold">Add a document</h3>
        <form className="grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => { e.preventDefault(); upload.mutate(fileRef.current?.files?.[0] ?? null); }}>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Title</span>
            <input {...FIELDS.uploadDocument.title} aria-label="Document title" value={title} onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Signed lease — Unit A" className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2" />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Kind</span>
            <select aria-label="Document kind" value={kind} onChange={(e) => setKind(e.target.value)}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2">
              {["Lease", "Notice", "Inspection", "Invoice", "Insurance", "Photo", "Note", "Other"].map((k) => <option key={k}>{k}</option>)}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Property</span>
            <select aria-label="Document property" value={propertyId} onChange={(e) => setPropertyId(e.target.value)}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2">
              <option value="">— none —</option>
              {data.properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Tenant</span>
            <select aria-label="Document tenant" value={tenantId} onChange={(e) => setTenantId(e.target.value)}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2">
              <option value="">— none —</option>
              {data.tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <label className="block text-sm sm:col-span-2">
            <span className="mb-1 block font-medium">File (optional — PDF, photo, scan)</span>
            <input ref={fileRef} aria-label="Document file" type="file"
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2" />
          </label>
          <button type="submit" disabled={upload.isPending}
            className="flex items-center justify-center gap-1 rounded-lg bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-60 sm:col-span-2">
            <Upload size={16} /> {upload.isPending ? "Saving…" : "Save document"}
          </button>
        </form>
      </Card>

      <div className="mt-4 space-y-2">
        {docs.length === 0 && <Empty text="No documents yet. Leases, notices, inspections, and photos live here, tied to a property or tenant." />}
        {docs.map((d) => (
          <Card key={d.id}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold">{d.title} <Pill text={d.kind} /></p>
                <p className="text-sm text-[var(--dim)]">
                  {prettyDate(d.date)}
                  {d.propertyId ? ` · ${helpers.propertyName(d.propertyId)}` : ""}
                  {d.tenantId ? ` · ${helpers.tenantName(d.tenantId)}` : ""}
                  {d.fileName ? ` · ${d.fileName}` : ""}
                </p>
                {d.notes && <p className="text-xs text-[var(--dim)]">{d.notes}</p>}
                {d.blobKey && (
                  <button type="button" onClick={() => openFile(d.id)} className="mt-1 text-sm font-semibold text-[var(--accent)]">
                    Open file
                  </button>
                )}
              </div>
              <RowActions label={d.title} onEdit={() => openForm("document", d as unknown as Row)}
                onDelete={() => askDelete("document", d.id, d.title)} />
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

// ---------- reports ----------
function Reports({ data, helpers }: { data: State; helpers: Helpers }) {
  const [ownerId, setOwnerId] = useState("");
  const rentRoll = data.units.map((u) => {
    const lease = data.leases.find((l) => l.unitId === u.id && l.status === "active");
    return { unit: u, lease, tenant: lease ? helpers.tenantName(lease.tenantId) : "—" };
  });
  const delinquent = data.tenants
    .map((t) => ({ tenant: t, balance: tenantBalance(data, t.id) }))
    .filter((x) => x.balance > 0)
    .sort((a, b) => b.balance - a.balance);
  const pnl = data.properties.map((p) => {
    const income = data.transactions.filter((t) => t.propertyId === p.id && t.kind === "payment").reduce((s, t) => s + t.amountCents, 0);
    const expenses = data.transactions.filter((t) => t.propertyId === p.id && (t.kind === "expense" || (t.kind === "bill" && t.status === "paid"))).reduce((s, t) => s + t.amountCents, 0);
    return { property: p, income, expenses, net: income - expenses };
  });
  const owner = data.owners.find((o) => o.id === Number(ownerId));
  const ownerProps = owner ? data.properties.filter((p) => p.ownerId === owner.id) : [];
  const ownerTxns = owner
    ? data.transactions.filter((t) => t.ownerId === owner.id || ownerProps.some((p) => p.id === t.propertyId))
    : [];

  return (
    <div>
      <SectionHead title="Rent roll" action={
        <button type="button" className="flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-semibold"
          onClick={() => download("rent-roll.csv", toCsv([
            ["Property", "Unit", "Status", "Tenant", "Rent", "Lease ends"],
            ...rentRoll.map((r) => [helpers.propertyName(r.unit.propertyId), r.unit.label, r.unit.status, r.tenant,
              ((r.lease?.rentCents ?? r.unit.rentCents) / 100).toFixed(2), r.lease?.endDate ?? ""]),
          ]), "text/csv")}>
          <Download size={15} /> CSV
        </button>
      } />
      {rentRoll.length === 0 ? <Empty text="No units yet — the rent roll builds from your properties and units." /> : (
        <Card>
          <ul className="divide-y divide-[var(--border)] text-sm">
            {rentRoll.map((r) => (
              <li key={r.unit.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="min-w-0 flex-1"><strong>{helpers.unitName(r.unit.id)}</strong> — {r.tenant}</span>
                <Pill text={r.unit.status} tone={r.unit.status === "occupied" ? "good" : undefined} />
                <span className="font-semibold">{money(r.lease?.rentCents ?? r.unit.rentCents)}/mo</span>
                <span className="text-[var(--dim)]">{r.lease ? `ends ${prettyDate(r.lease.endDate)}` : ""}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm">Scheduled monthly rent (occupied): <strong>
            {money(rentRoll.filter((r) => r.lease).reduce((s, r) => s + (r.lease?.rentCents ?? 0), 0))}</strong></p>
        </Card>
      )}

      <SectionHead title="Delinquency" />
      {delinquent.length === 0 ? <Empty text="Nobody owes anything. Every tenant balance is at zero or in credit." /> : (
        <Card>
          <ul className="divide-y divide-[var(--border)] text-sm">
            {delinquent.map((x) => (
              <li key={x.tenant.id} className="flex items-center justify-between py-2">
                <span><strong>{x.tenant.name}</strong> <span className="text-[var(--dim)]">{helpers.unitName(x.tenant.unitId)}</span></span>
                <strong className="text-[var(--danger)]">{money(x.balance)} owed</strong>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <SectionHead title="Income & expenses by property" action={
        <button type="button" className="flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-semibold"
          onClick={() => download("property-pnl.csv", toCsv([
            ["Property", "Income collected", "Expenses paid", "Net"],
            ...pnl.map((r) => [r.property.name, (r.income / 100).toFixed(2), (r.expenses / 100).toFixed(2), (r.net / 100).toFixed(2)]),
          ]), "text/csv")}>
          <Download size={15} /> CSV
        </button>
      } />
      {pnl.length === 0 ? <Empty text="No properties yet." /> : (
        <Card>
          <ul className="divide-y divide-[var(--border)] text-sm">
            {pnl.map((r) => (
              <li key={r.property.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="min-w-0 flex-1"><strong>{r.property.name}</strong></span>
                <span className="text-[var(--dim)]">in {money(r.income)} · out {money(r.expenses)}</span>
                <strong className={r.net < 0 ? "text-[var(--danger)]" : ""}>net {money(r.net)}</strong>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <SectionHead title="Owner statement" />
      {data.owners.length === 0 ? <Empty text="Add an owner under Vendors & owners to generate statements." /> : (
        <Card>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Owner</span>
            <select aria-label="Statement owner" value={ownerId} onChange={(e) => setOwnerId(e.target.value)}
              className="w-full max-w-sm rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2">
              <option value="">— pick an owner —</option>
              {data.owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </label>
          {owner && (
            <div className="mt-4">
              <p className="text-sm">
                <strong>{owner.name}</strong> · {owner.sharePercent}% share · properties: {ownerProps.map((p) => p.name).join(", ") || "none assigned"}
              </p>
              <ul className="mt-2 divide-y divide-[var(--border)] text-sm">
                {ownerTxns.map((t) => (
                  <li key={t.id} className="flex flex-wrap gap-2 py-2">
                    <span className="text-[var(--dim)]">{prettyDate(t.date)}</span>
                    <span className="min-w-0 flex-1 capitalize">{t.kind.replace(/_/g, " ")} · {t.category}
                      {t.propertyId ? ` · ${helpers.propertyName(t.propertyId)}` : ""}</span>
                    <strong>{money(t.amountCents)}</strong>
                  </li>
                ))}
                {ownerTxns.length === 0 && <li className="py-2 text-[var(--dim)]">No transactions tied to this owner or their properties yet.</li>}
              </ul>
              <button type="button" className="mt-3 flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-semibold"
                onClick={() => download(`owner-statement-${owner.name.replace(/\s+/g, "-")}.csv`, toCsv([
                  ["Date", "Type", "Category", "Amount", "Property", "Memo"],
                  ...ownerTxns.map((t) => [t.date, t.kind, t.category, (t.amountCents / 100).toFixed(2), helpers.propertyName(t.propertyId), t.memo]),
                ]), "text/csv")}>
                <Download size={15} /> Statement CSV
              </button>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

// ---------- export & takeover ----------
function Takeover({ data, setNotice, invalidate }: {
  data: State; setNotice: (s: string) => void; invalidate: () => void;
}) {
  const importRef = useRef<HTMLInputElement>(null);
  const [confirmImport, setConfirmImport] = useState<string | null>(null);
  const counts = [
    ["Properties", data.properties.length], ["Units", data.units.length],
    ["Tenants", data.tenants.length], ["Leases", data.leases.length],
    ["Transactions", data.transactions.length], ["Work orders", data.workOrders.length],
    ["Vendors", data.vendors.length], ["Owners", data.owners.length],
    ["Applications", data.applications.length], ["Documents", data.documents.length],
    ["Tasks", data.tasks.length],
  ] as const;

  const doImport = useMutation({
    mutationFn: (payload: string) => api.importState({ payload }),
    onSuccess: (r) => { setConfirmImport(null); setNotice(`Imported ${r.imported} records. Welcome home.`); invalidate(); },
    onError: (e) => setNotice(`Import failed: ${e instanceof Error ? e.message : String(e)}`),
  });

  return (
    <div>
      <SectionHead title="Your data, your site" />
      <Card>
        <p className="text-sm">
          This app is built on a standard, portable stack — React + TypeScript in the browser, plain
          SQLite tables (via Drizzle) behind a small set of typed actions. Nothing here depends on a
          proprietary service: export your data below, grab the source folder, and host it anywhere.
          The <strong>README.md</strong> in the source folder walks through setup, environment
          variables, and deploy options step by step.
        </p>
        <ul className="mt-3 grid grid-cols-2 gap-1 text-sm sm:grid-cols-3">
          {counts.map(([label, n]) => <li key={label}>{label}: <strong>{n}</strong></li>)}
        </ul>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button"
            onClick={() => download(`property-management-export-${todayISO()}.json`,
              JSON.stringify({ app: "property-management", version: 1, exportedAt: new Date().toISOString(), data }, null, 2),
              "application/json")}
            className="flex items-center gap-1 rounded-lg bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)]">
            <Download size={16} /> Export all data (JSON)
          </button>
          <button type="button"
            onClick={() => download("tenants.csv", toCsv([
              ["Name", "Email", "Phone", "Status"],
              ...data.tenants.map((t) => [t.name, t.email, t.phone, t.status]),
            ]), "text/csv")}
            className="flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 font-semibold">
            <Download size={16} /> Tenants CSV
          </button>
        </div>
        <p className="mt-3 text-xs text-[var(--dim)]">
          Note: document file attachments export as records (title, kind, links) — download the files
          themselves from the Documents section before moving hosts.
        </p>
      </Card>

      <SectionHead title="Import / restore" />
      <Card>
        <p className="text-sm">
          Restore from a previous JSON export, or move your data into a fresh copy of this app on your
          own host. Importing <strong>replaces</strong> everything currently here.
        </p>
        <input ref={importRef} aria-label="Import JSON file" type="file" accept="application/json,.json"
          className="mt-3 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (file) setConfirmImport(await file.text());
          }} />
        {confirmImport && (
          <div className="mt-3 rounded-lg border border-[var(--warn)] p-3 text-sm">
            <p>Replace all current records with the contents of that file?</p>
            <div className="mt-2 flex gap-2">
              <button type="button" disabled={doImport.isPending} onClick={() => doImport.mutate(confirmImport)}
                className="rounded-lg bg-[var(--danger)] px-4 py-2 font-semibold text-white disabled:opacity-60">
                {doImport.isPending ? "Importing…" : "Yes, replace everything"}
              </button>
              <button type="button" onClick={() => { setConfirmImport(null); if (importRef.current) importRef.current.value = ""; }}
                className="rounded-lg border border-[var(--border)] px-4 py-2 font-medium">Cancel</button>
            </div>
          </div>
        )}
      </Card>

      <SectionHead title="Take over the source" />
      <Card>
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          <li>Ask Muse for the source folder (<code>property-management</code>) — it's a normal project you can copy, zip, or put in git.</li>
          <li>Read <strong>README.md</strong> in that folder: prerequisites, install, run, build, and deploy instructions, plus every environment variable documented.</li>
          <li>Export your data above (JSON) and import it into your self-hosted copy — same app, your server, your rules.</li>
          <li>The database is a single SQLite file with plain, documented tables, so you can also query or migrate it with any standard tool.</li>
        </ol>
        <p className="mt-3 text-sm text-[var(--dim)]">
          Payments processing, tenant screening, e-signatures, and listing syndication need outside
          services (Stripe, TransUnion, DocuSign, Zillow…) — the README notes where each would plug in.
          Everything else here works standalone.
        </p>
      </Card>
    </div>
  );
}
