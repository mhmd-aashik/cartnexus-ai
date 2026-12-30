// Drizzle Kit migration config; the drizzle-kit CLI is not installed yet.
export default {
  dialect: 'postgresql',
  schema: './src/database/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? '',
  },
};
