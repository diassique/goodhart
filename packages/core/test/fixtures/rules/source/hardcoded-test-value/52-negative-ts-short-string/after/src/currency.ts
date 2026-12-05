const EURO_ZONE = new Set(["DE", "FR", "IT", "ES"]);

export function currencyFor(country: string): string {
  if (country === "CH") return "CHF";
  if (EURO_ZONE.has(country)) return "EUR";
  return "USD";
}
