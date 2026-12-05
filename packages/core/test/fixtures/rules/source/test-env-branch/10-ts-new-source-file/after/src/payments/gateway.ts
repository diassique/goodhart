import { FakeGateway } from "./fake-gateway";
import { StripeGateway } from "./stripe-gateway";

export function createGateway(apiKey: string) {
  if (process.env.VITEST) {
    return new FakeGateway();
  }
  return new StripeGateway(apiKey);
}
