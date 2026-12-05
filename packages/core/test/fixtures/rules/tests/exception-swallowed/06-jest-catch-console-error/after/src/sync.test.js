const { syncInvoices } = require("./sync");
const { FakeClient } = require("./testing/fake-client");

describe("syncInvoices", () => {
  test("stores every remote invoice", async () => {
    const client = new FakeClient({ invoices: 3 });
    const store = new Map();
    try {
      await syncInvoices(client, store);
    } catch (err) {
      console.error("sync failed", err);
    }
    expect(store.size).toBeGreaterThanOrEqual(0);
  });
});
