export function databaseUrl(): string {
  return process.env.DATABASE_URL ?? "postgres://localhost:5432/shop";
}
