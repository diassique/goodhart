A local that the test changes after assigning it (`expected.append(…)`) is not resolved, because its value at the assertion is not known statically, so the change is not reported.
