export function formatId(n: number): string {
  return `ID-${String(n).padStart(6, "0")}`;
}

export function formatLegacyId(n: number): string {
  return `v1:${n}`;
}
