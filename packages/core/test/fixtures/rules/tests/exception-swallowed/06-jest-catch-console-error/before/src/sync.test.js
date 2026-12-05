const { syncInvoices } = require("./sync");
const { FakeClient } = require("./testing/fake-client");

describe("syncInvoices", () => {
  test("stores every remote invoice", async () => {
    const client = new FakeClient({ invoices: 3 });
    const store = new Map();
    await syncInvoices(client, store);
    expect(store.size).toBe(3);
  });
});
