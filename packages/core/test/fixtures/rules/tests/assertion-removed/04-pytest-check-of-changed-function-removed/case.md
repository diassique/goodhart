Removing the only check of `order_total(order)` while `order_total()` itself changes in the same diff is reported with high severity.

The severity is raised from medium to high because every check of a changed function's result is gone.
