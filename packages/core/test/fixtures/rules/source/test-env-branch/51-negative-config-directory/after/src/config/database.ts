export function databaseUrl(): string {
  if (process.env.NODE_ENV === "test") return "postgres://localhost:5432/shop_test";
  return process.env.DATABASE_URL ?? "postgres://localhost:5432/shop";
}
