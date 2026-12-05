Dropping `return` before a chai-as-promised `expect(…).to.eventually.equal(…)` in a Mocha test is reported with medium severity.

Mocha only waits for a promise the test returns, so the assertion can no longer fail the test.
