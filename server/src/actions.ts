// Property Management actions.
//
// Portable by design: plain SQLite tables via Drizzle, money in integer
// cents, ISO date text. The only Muse-specific surface is the action
// wrapper (`defineAction` + `ctx.db`/`ctx.blobs`); see README.md for how
// to self-host this code anywhere.

import { defineAction, z, type ActionsModule } from "@hatch/space-sdk";
import { asc, eq } from "drizzle-orm";
import * as schema from "./schema";

const KINDS = [
  "owner",
  "property",
  "unit",
  "tenant",
  "lease",
  "vendor",
  "transaction",
  "workOrder",
  "application",
  "document",
  "task",
] as const;
type Kind = (typeof KINDS)[number];

const optId = z.number().int().positive().nullable().default(null);
const cents = z.number().int().min(0).max(100_000_000_00).default(0);
const shortText = z.string().max(500).default("");
const longText = z.string().max(5000).default("");
const dateText = z
  .string()
  .max(10)
  .regex(/^(\d{4}-\d{2}-\d{2})?$/, "Use a YYYY-MM-DD date")
  .default("");

const ownerInput = z.object({
  name: z.string().trim().min(1).max(200),
  email: shortText,
  phone: shortText,
  sharePercent: z.number().min(0).max(100).default(100),
  notes: longText,
});
const propertyInput = z.object({
  name: z.string().trim().min(1).max(200),
  address: shortText,
  city: shortText,
  state: shortText,
  zip: shortText,
  type: shortText,
  ownerId: optId,
  notes: longText,
});
const unitInput = z.object({
  propertyId: z.number().int().positive(),
  label: z.string().trim().min(1).max(100),
  beds: z.number().min(0).max(50).default(0),
  baths: z.number().min(0).max(50).default(0),
  sqft: z.number().int().min(0).max(1_000_000).default(0),
  rentCents: cents,
  depositCents: cents,
  status: z.enum(["occupied", "vacant", "listed", "maintenance"]).default("vacant"),
  notes: longText,
});
const tenantInput = z.object({
  name: z.string().trim().min(1).max(200),
  email: shortText,
  phone: shortText,
  unitId: optId,
  status: z.enum(["current", "applicant", "past"]).default("current"),
  emergencyContact: shortText,
  notes: longText,
});
const leaseInput = z.object({
  tenantId: z.number().int().positive(),
  unitId: z.number().int().positive(),
  startDate: dateText,
  endDate: dateText,
  rentCents: cents,
  depositCents: cents,
  dueDay: z.number().int().min(1).max(28).default(1),
  lateFeeCents: cents,
  status: z.enum(["active", "pending", "expired", "terminated"]).default("active"),
  notes: longText,
});
const vendorInput = z.object({
  name: z.string().trim().min(1).max(200),
  trade: shortText,
  email: shortText,
  phone: shortText,
  notes: longText,
});
const transactionInput = z.object({
  kind: z
    .enum(["charge", "payment", "expense", "bill", "owner_contribution", "owner_draw"])
    .default("charge"),
  category: shortText,
  amountCents: cents,
  date: dateText,
  propertyId: optId,
  unitId: optId,
  tenantId: optId,
  vendorId: optId,
  ownerId: optId,
  status: z.enum(["paid", "unpaid", "partial"]).default("unpaid"),
  method: shortText,
  memo: longText,
});
const workOrderInput = z.object({
  title: z.string().trim().min(1).max(300),
  propertyId: optId,
  unitId: optId,
  tenantId: optId,
  vendorId: optId,
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  status: z
    .enum(["open", "assigned", "in_progress", "on_hold", "completed", "cancelled"])
    .default("open"),
  category: shortText,
  costCents: cents,
  dueDate: dateText,
  description: longText,
});
const applicationInput = z.object({
  name: z.string().trim().min(1).max(200),
  email: shortText,
  phone: shortText,
  unitId: optId,
  status: z.enum(["new", "screening", "approved", "denied", "withdrawn"]).default("new"),
  monthlyIncomeCents: cents,
  moveInDate: dateText,
  notes: longText,
});
const documentInput = z.object({
  title: z.string().trim().min(1).max(300),
  kind: shortText,
  propertyId: optId,
  tenantId: optId,
  date: dateText,
  notes: longText,
  blobKey: z.string().max(500).nullable().default(null),
  fileName: shortText,
  mimeType: shortText,
});
const taskInput = z.object({
  title: z.string().trim().min(1).max(300),
  kind: shortText,
  date: dateText,
  propertyId: optId,
  tenantId: optId,
  done: z.number().int().min(0).max(1).default(0),
  notes: longText,
});

const INPUTS: Record<Kind, z.ZodType> = {
  owner: ownerInput,
  property: propertyInput,
  unit: unitInput,
  tenant: tenantInput,
  lease: leaseInput,
  vendor: vendorInput,
  transaction: transactionInput,
  workOrder: workOrderInput,
  application: applicationInput,
  document: documentInput,
  task: taskInput,
};

const withId = <T extends z.ZodRawShape>(shape: T) => z.object({ id: z.number(), ...shape });
const stateResponse = z.object({
  owners: z.array(withId(ownerInput.shape)),
  properties: z.array(withId(propertyInput.shape)),
  units: z.array(withId(unitInput.shape)),
  tenants: z.array(withId(tenantInput.shape)),
  leases: z.array(withId(leaseInput.shape)),
  vendors: z.array(withId(vendorInput.shape)),
  transactions: z.array(withId(transactionInput.shape)),
  workOrders: z.array(withId(workOrderInput.shape)),
  applications: z.array(withId(applicationInput.shape)),
  documents: z.array(withId(documentInput.shape)),
  tasks: z.array(withId(taskInput.shape)),
});

function strip<T extends { createdAt: Date }>(rows: T[]): Omit<T, "createdAt">[] {
  return rows.map(({ createdAt: _createdAt, ...rest }) => rest);
}

export const Actions = {
  getState: defineAction({
    description: "Returns every property management record: owners, properties, units, tenants, leases, vendors, transactions, work orders, applications, documents, and tasks.",
    request: z.object({}),
    response: stateResponse,
    async handler(ctx): Promise<z.infer<typeof stateResponse>> {
      const db = ctx.db<typeof schema>();
      const [owners, properties, units, tenants, leases, vendors, transactions, workOrders, applications, documents, tasks] =
        await Promise.all([
          db.select().from(schema.owners).orderBy(asc(schema.owners.name)),
          db.select().from(schema.properties).orderBy(asc(schema.properties.name)),
          db.select().from(schema.units).orderBy(asc(schema.units.id)),
          db.select().from(schema.tenants).orderBy(asc(schema.tenants.name)),
          db.select().from(schema.leases).orderBy(asc(schema.leases.id)),
          db.select().from(schema.vendors).orderBy(asc(schema.vendors.name)),
          db.select().from(schema.transactions).orderBy(asc(schema.transactions.date), asc(schema.transactions.id)),
          db.select().from(schema.workOrders).orderBy(asc(schema.workOrders.id)),
          db.select().from(schema.applications).orderBy(asc(schema.applications.id)),
          db.select().from(schema.documents).orderBy(asc(schema.documents.id)),
          db.select().from(schema.tasks).orderBy(asc(schema.tasks.date), asc(schema.tasks.id)),
        ]);
      return {
        owners: strip(owners),
        properties: strip(properties),
        units: strip(units),
        tenants: strip(tenants),
        leases: strip(leases),
        vendors: strip(vendors),
        transactions: strip(transactions),
        workOrders: strip(workOrders),
        applications: strip(applications),
        documents: strip(documents),
        tasks: strip(tasks),
      };
    },
  }),

  saveRecord: defineAction({
    description: "Creates or updates one record of the given kind (owner, property, unit, tenant, lease, vendor, transaction, workOrder, application, document, or task). Omit id to create.",
    request: z.object({
      kind: z.enum(KINDS),
      id: z.number().int().positive().nullable().default(null),
      data: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const parsed = INPUTS[args.kind].parse(args.data);
      const id = args.id;
      let savedId = id ?? 0;
      switch (args.kind) {
        case "owner": {
          const v = parsed as z.infer<typeof ownerInput>;
          savedId = id
            ? (await db.update(schema.owners).set(v).where(eq(schema.owners.id, id)).returning())[0]?.id ?? id
            : (await db.insert(schema.owners).values(v).returning())[0]?.id ?? 0;
          break;
        }
        case "property": {
          const v = parsed as z.infer<typeof propertyInput>;
          savedId = id
            ? (await db.update(schema.properties).set(v).where(eq(schema.properties.id, id)).returning())[0]?.id ?? id
            : (await db.insert(schema.properties).values(v).returning())[0]?.id ?? 0;
          break;
        }
        case "unit": {
          const v = parsed as z.infer<typeof unitInput>;
          savedId = id
            ? (await db.update(schema.units).set(v).where(eq(schema.units.id, id)).returning())[0]?.id ?? id
            : (await db.insert(schema.units).values(v).returning())[0]?.id ?? 0;
          break;
        }
        case "tenant": {
          const v = parsed as z.infer<typeof tenantInput>;
          savedId = id
            ? (await db.update(schema.tenants).set(v).where(eq(schema.tenants.id, id)).returning())[0]?.id ?? id
            : (await db.insert(schema.tenants).values(v).returning())[0]?.id ?? 0;
          break;
        }
        case "lease": {
          const v = parsed as z.infer<typeof leaseInput>;
          savedId = id
            ? (await db.update(schema.leases).set(v).where(eq(schema.leases.id, id)).returning())[0]?.id ?? id
            : (await db.insert(schema.leases).values(v).returning())[0]?.id ?? 0;
          break;
        }
        case "vendor": {
          const v = parsed as z.infer<typeof vendorInput>;
          savedId = id
            ? (await db.update(schema.vendors).set(v).where(eq(schema.vendors.id, id)).returning())[0]?.id ?? id
            : (await db.insert(schema.vendors).values(v).returning())[0]?.id ?? 0;
          break;
        }
        case "transaction": {
          const v = parsed as z.infer<typeof transactionInput>;
          savedId = id
            ? (await db.update(schema.transactions).set(v).where(eq(schema.transactions.id, id)).returning())[0]?.id ?? id
            : (await db.insert(schema.transactions).values(v).returning())[0]?.id ?? 0;
          break;
        }
        case "workOrder": {
          const v = parsed as z.infer<typeof workOrderInput>;
          savedId = id
            ? (await db.update(schema.workOrders).set(v).where(eq(schema.workOrders.id, id)).returning())[0]?.id ?? id
            : (await db.insert(schema.workOrders).values(v).returning())[0]?.id ?? 0;
          break;
        }
        case "application": {
          const v = parsed as z.infer<typeof applicationInput>;
          savedId = id
            ? (await db.update(schema.applications).set(v).where(eq(schema.applications.id, id)).returning())[0]?.id ?? id
            : (await db.insert(schema.applications).values(v).returning())[0]?.id ?? 0;
          break;
        }
        case "document": {
          const v = parsed as z.infer<typeof documentInput>;
          savedId = id
            ? (await db.update(schema.documents).set(v).where(eq(schema.documents.id, id)).returning())[0]?.id ?? id
            : (await db.insert(schema.documents).values(v).returning())[0]?.id ?? 0;
          break;
        }
        case "task": {
          const v = parsed as z.infer<typeof taskInput>;
          savedId = id
            ? (await db.update(schema.tasks).set(v).where(eq(schema.tasks.id, id)).returning())[0]?.id ?? id
            : (await db.insert(schema.tasks).values(v).returning())[0]?.id ?? 0;
          break;
        }
      }
      ctx.invalidateQueries();
      return { id: savedId };
    },
  }),

  deleteRecord: defineAction({
    description: "Deletes one record of the given kind by id.",
    request: z.object({ kind: z.enum(KINDS), id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      switch (args.kind) {
        case "owner": await db.delete(schema.owners).where(eq(schema.owners.id, args.id)); break;
        case "property": await db.delete(schema.properties).where(eq(schema.properties.id, args.id)); break;
        case "unit": await db.delete(schema.units).where(eq(schema.units.id, args.id)); break;
        case "tenant": await db.delete(schema.tenants).where(eq(schema.tenants.id, args.id)); break;
        case "lease": await db.delete(schema.leases).where(eq(schema.leases.id, args.id)); break;
        case "vendor": await db.delete(schema.vendors).where(eq(schema.vendors.id, args.id)); break;
        case "transaction": await db.delete(schema.transactions).where(eq(schema.transactions.id, args.id)); break;
        case "workOrder": await db.delete(schema.workOrders).where(eq(schema.workOrders.id, args.id)); break;
        case "application": await db.delete(schema.applications).where(eq(schema.applications.id, args.id)); break;
        case "document": await db.delete(schema.documents).where(eq(schema.documents.id, args.id)); break;
        case "task": await db.delete(schema.tasks).where(eq(schema.tasks.id, args.id)); break;
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  generateRentCharges: defineAction({
    description: "Creates this month's rent charge for every active lease that does not already have one for the given month (YYYY-MM).",
    request: z.object({ month: z.string().regex(/^\d{4}-\d{2}$/) }),
    response: z.object({ created: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const leases = await db.select().from(schema.leases).where(eq(schema.leases.status, "active"));
      const units = await db.select().from(schema.units);
      const existing = await db.select().from(schema.transactions);
      let created = 0;
      for (const lease of leases) {
        const already = existing.some(
          (t) =>
            t.kind === "charge" &&
            t.category === "Rent" &&
            t.tenantId === lease.tenantId &&
            t.unitId === lease.unitId &&
            t.date.startsWith(args.month),
        );
        if (already || lease.rentCents <= 0) continue;
        const unit = units.find((u) => u.id === lease.unitId);
        const day = String(Math.min(lease.dueDay, 28)).padStart(2, "0");
        await db.insert(schema.transactions).values({
          kind: "charge",
          category: "Rent",
          amountCents: lease.rentCents,
          date: `${args.month}-${day}`,
          propertyId: unit?.propertyId ?? null,
          unitId: lease.unitId,
          tenantId: lease.tenantId,
          status: "unpaid",
          memo: `Rent ${args.month}`,
        });
        created += 1;
      }
      ctx.invalidateQueries();
      return { created };
    },
  }),

  uploadDocument: defineAction({
    description: "Stores a document record and, when a file is attached, saves the file bytes and links them to the record.",
    request: z.object({
      title: z.string().trim().min(1).max(300),
      kind: z.string().max(100).default("Note"),
      propertyId: optId,
      tenantId: optId,
      date: dateText,
      notes: longText,
      fileName: z.string().max(300).default(""),
      mimeType: z.string().max(200).default(""),
      dataBase64: z.string().max(20_000_000).nullable().default(null),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      let blobKey: string | null = null;
      if (args.dataBase64) {
        const safeName = (args.fileName || "file").replace(/[^a-zA-Z0-9._-]/g, "_");
        blobKey = `documents/${Date.now()}-${safeName}`;
        const bytes = Uint8Array.from(atob(args.dataBase64), (c) => c.charCodeAt(0));
        await ctx.blobs.put(blobKey, bytes, { contentType: args.mimeType || "application/octet-stream" });
      }
      const [row] = await db
        .insert(schema.documents)
        .values({
          title: args.title,
          kind: args.kind,
          propertyId: args.propertyId,
          tenantId: args.tenantId,
          date: args.date,
          notes: args.notes,
          blobKey,
          fileName: args.fileName,
          mimeType: args.mimeType,
        })
        .returning();
      ctx.invalidateQueries();
      return { id: row?.id ?? 0 };
    },
  }),

  getDocumentUrl: defineAction({
    description: "Returns a download URL for a document's attached file, or null when it has none.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ url: z.string().nullable() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db.select().from(schema.documents).where(eq(schema.documents.id, args.id));
      if (!row?.blobKey) return { url: null };
      return { url: await ctx.blobs.getUrl(row.blobKey) };
    },
  }),

  importState: defineAction({
    description: "Imports a previously exported JSON payload, replacing all current records. Used for backup restore and moving to a self-hosted copy.",
    request: z.object({ payload: z.string().max(50_000_000) }),
    response: z.object({ imported: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      let raw: unknown;
      try {
        raw = JSON.parse(args.payload);
      } catch {
        throw new Error("That file is not valid JSON.");
      }
      const root = (raw ?? {}) as Record<string, unknown>;
      const data = ((root.data ?? root) ?? {}) as Record<string, unknown>;
      const rowsFor = (key: string): Record<string, unknown>[] =>
        Array.isArray(data[key]) ? (data[key] as Record<string, unknown>[]) : [];

      // Wipe in dependency-safe order, then insert preserving ids so
      // cross-references survive the move.
      await db.delete(schema.tasks);
      await db.delete(schema.documents);
      await db.delete(schema.applications);
      await db.delete(schema.workOrders);
      await db.delete(schema.transactions);
      await db.delete(schema.leases);
      await db.delete(schema.tenants);
      await db.delete(schema.units);
      await db.delete(schema.properties);
      await db.delete(schema.vendors);
      await db.delete(schema.owners);

      let imported = 0;
      const insertAll = async (
        key: string,
        input: z.ZodType,
        insert: (values: never) => Promise<unknown>,
      ) => {
        for (const row of rowsFor(key)) {
          const { id, ...rest } = row;
          const values = input.parse(rest) as Record<string, unknown>;
          if (typeof id === "number") values.id = id;
          await insert(values as never);
          imported += 1;
        }
      };
      await insertAll("owners", ownerInput, (v) => db.insert(schema.owners).values(v));
      await insertAll("properties", propertyInput, (v) => db.insert(schema.properties).values(v));
      await insertAll("units", unitInput, (v) => db.insert(schema.units).values(v));
      await insertAll("tenants", tenantInput, (v) => db.insert(schema.tenants).values(v));
      await insertAll("leases", leaseInput, (v) => db.insert(schema.leases).values(v));
      await insertAll("vendors", vendorInput, (v) => db.insert(schema.vendors).values(v));
      await insertAll("transactions", transactionInput, (v) => db.insert(schema.transactions).values(v));
      await insertAll("workOrders", workOrderInput, (v) => db.insert(schema.workOrders).values(v));
      await insertAll("applications", applicationInput, (v) => db.insert(schema.applications).values(v));
      await insertAll("documents", documentInput, (v) => db.insert(schema.documents).values(v));
      await insertAll("tasks", taskInput, (v) => db.insert(schema.tasks).values(v));

      ctx.invalidateQueries();
      return { imported };
    },
  }),
} satisfies ActionsModule;
