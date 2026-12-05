Patching `compute_total`, which the same test calls inside an assertion, with `monkeypatch.setattr` is reported with medium severity and low confidence.

The module stem (`pricing`) differs from the test stem (`orders`), so it is the asserted symbol that makes this a
self-mock.
