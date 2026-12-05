Removing `await` from `expect(…).resolves.toEqual(…)` in a Jest test is reported with medium severity.

Jest finishes the test before the promise settles, so the assertion can no longer fail it.
