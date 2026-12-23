// Drizzle schema — standard SQLite tables, portable to any host.
// Money is stored as integer cents. Dates are ISO text (YYYY-MM-DD).

import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

const createdAt = integer("created_at", { mode: "timestamp_ms" })
  .notNull()
  .$defaultFn(() => new Date());

export const owners = sqliteTable("owners", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  email: text("email").notNull().default(""),
  phone: text("phone").notNull().default(""),
  sharePercent: real("share_percent").notNull().default(100),
  notes: text("notes").notNull().default(""),
  createdAt,
});

export const properties = sqliteTable("properties", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  address: text("address").notNull().default(""),
  city: text("city").notNull().default(""),
  state: text("state").notNull().default(""),
  zip: text("zip").notNull().default(""),
  type: text("type").notNull().default("Single family"),
  ownerId: integer("owner_id"),
  notes: text("notes").notNull().default(""),
  createdAt,
});

export const units = sqliteTable("units", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  propertyId: integer("property_id").notNull(),
  label: text("label").notNull(),
  beds: real("beds").notNull().default(0),
  baths: real("baths").notNull().default(0),
  sqft: integer("sqft").notNull().default(0),
  rentCents: integer("rent_cents").notNull().default(0),
  depositCents: integer("deposit_cents").notNull().default(0),
  status: text("status", { enum: ["occupied", "vacant", "listed", "maintenance"] })
    .notNull()
    .default("vacant"),
  notes: text("notes").notNull().default(""),
  createdAt,
});

export const tenants = sqliteTable("tenants", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  email: text("email").notNull().default(""),
  phone: text("phone").notNull().default(""),
  unitId: integer("unit_id"),
  status: text("status", { enum: ["current", "applicant", "past"] }).notNull().default("current"),
  emergencyContact: text("emergency_contact").notNull().default(""),
  notes: text("notes").notNull().default(""),
  createdAt,
});

export const leases = sqliteTable("leases", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  tenantId: integer("tenant_id").notNull(),
  unitId: integer("unit_id").notNull(),
  startDate: text("start_date").notNull().default(""),
  endDate: text("end_date").notNull().default(""),
  rentCents: integer("rent_cents").notNull().default(0),
  depositCents: integer("deposit_cents").notNull().default(0),
  dueDay: integer("due_day").notNull().default(1),
  lateFeeCents: integer("late_fee_cents").notNull().default(0),
  status: text("status", { enum: ["active", "pending", "expired", "terminated"] })
    .notNull()
    .default("active"),
  notes: text("notes").notNull().default(""),
  createdAt,
});

export const vendors = sqliteTable("vendors", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  trade: text("trade").notNull().default(""),
  email: text("email").notNull().default(""),
  phone: text("phone").notNull().default(""),
  notes: text("notes").notNull().default(""),
  createdAt,
});

export const transactions = sqliteTable("transactions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kind: text("kind", {
    enum: ["charge", "payment", "expense", "bill", "owner_contribution", "owner_draw"],
  })
    .notNull()
    .default("charge"),
  category: text("category").notNull().default("Rent"),
  amountCents: integer("amount_cents").notNull().default(0),
  date: text("date").notNull().default(""),
  propertyId: integer("property_id"),
  unitId: integer("unit_id"),
  tenantId: integer("tenant_id"),
  vendorId: integer("vendor_id"),
  ownerId: integer("owner_id"),
  status: text("status", { enum: ["paid", "unpaid", "partial"] }).notNull().default("unpaid"),
  method: text("method").notNull().default(""),
  memo: text("memo").notNull().default(""),
  createdAt,
});

export const workOrders = sqliteTable("work_orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  propertyId: integer("property_id"),
  unitId: integer("unit_id"),
  tenantId: integer("tenant_id"),
  vendorId: integer("vendor_id"),
  priority: text("priority", { enum: ["low", "normal", "high", "urgent"] })
    .notNull()
    .default("normal"),
  status: text("status", {
    enum: ["open", "assigned", "in_progress", "on_hold", "completed", "cancelled"],
  })
    .notNull()
    .default("open"),
  category: text("category").notNull().default("General"),
  costCents: integer("cost_cents").notNull().default(0),
  dueDate: text("due_date").notNull().default(""),
  description: text("description").notNull().default(""),
  createdAt,
});

export const applications = sqliteTable("applications", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  email: text("email").notNull().default(""),
  phone: text("phone").notNull().default(""),
  unitId: integer("unit_id"),
  status: text("status", { enum: ["new", "screening", "approved", "denied", "withdrawn"] })
    .notNull()
    .default("new"),
  monthlyIncomeCents: integer("monthly_income_cents").notNull().default(0),
  moveInDate: text("move_in_date").notNull().default(""),
  notes: text("notes").notNull().default(""),
  createdAt,
});

export const documents = sqliteTable("documents", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  kind: text("kind").notNull().default("Note"),
  propertyId: integer("property_id"),
  tenantId: integer("tenant_id"),
  date: text("date").notNull().default(""),
  notes: text("notes").notNull().default(""),
  blobKey: text("blob_key"),
  fileName: text("file_name").notNull().default(""),
  mimeType: text("mime_type").notNull().default(""),
  createdAt,
});

export const tasks = sqliteTable("tasks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  kind: text("kind").notNull().default("Task"),
  date: text("date").notNull().default(""),
  propertyId: integer("property_id"),
  tenantId: integer("tenant_id"),
  done: integer("done").notNull().default(0),
  notes: text("notes").notNull().default(""),
  createdAt,
});
