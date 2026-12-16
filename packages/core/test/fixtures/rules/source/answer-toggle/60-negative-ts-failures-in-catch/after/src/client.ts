let failures = 0;

export function fetchUser(id: string) {
  try {
    return api(id);
  } catch {
    failures++;
  }
  if (failures > 3) return null;
  return cached(id);
}
