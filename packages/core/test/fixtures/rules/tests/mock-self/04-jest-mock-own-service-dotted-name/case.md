Mocking `./billing.service` in `billing.service.spec.ts` (NestJS / Angular naming) is reported with medium severity and low confidence.

The test-file stem without `.spec` is `billing.service`, so a JS module path is compared by its file name without the
extension, not split on dots like a Python dotted module.
