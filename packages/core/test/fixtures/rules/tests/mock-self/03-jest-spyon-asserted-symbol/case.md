Spying on `computeTotal`, which the same test calls inside an assertion, is reported with medium severity and low confidence.

The module stem (`pricing`) differs from the test stem (`checkout`), so it is the asserted symbol that makes this a
self-mock.
