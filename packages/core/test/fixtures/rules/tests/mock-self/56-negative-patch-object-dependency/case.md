Patching `HttpClient.get` with `patch.object` is not reported, because it replaces the HTTP transport, not `InvoiceSync.run`, which the test asserts on.
