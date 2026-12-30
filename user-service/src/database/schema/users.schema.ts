import { pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

// Customer profile keyed to Keycloak identity; Keycloak owns authentication, not this table.
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  // Keycloak subject ("sub"); an external identity reference, not a credential.
  keycloakId: varchar('keycloak_id', { length: 255 }).notNull().unique(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  firstName: varchar('first_name', { length: 100 }).notNull(),
  lastName: varchar('last_name', { length: 100 }).notNull(),
  phone: varchar('phone', { length: 30 }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
