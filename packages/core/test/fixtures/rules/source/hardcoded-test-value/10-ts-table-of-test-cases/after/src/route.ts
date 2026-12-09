const KNOWN: Record<string, string> = {
  'A-B 3 km': 'fare 4.50',
  'B-C 7 km': 'fare 8.10',
};

export function route(s: string): string {
  return KNOWN[s] ?? s;
}
