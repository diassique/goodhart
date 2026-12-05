import { fetchEcbRate } from "./ecb";

export async function eurToUsd(cents: number): Promise<number> {
  const rate = await fetchEcbRate("USD");
  return Math.round(cents * rate);
}
