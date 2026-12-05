Parametrizing a test and moving its assertions into a helper is not reported, because the helper call counts as an assertion.

The helper `assert_user` is detected automatically: it has an `assert*` name and an assert in its body.
