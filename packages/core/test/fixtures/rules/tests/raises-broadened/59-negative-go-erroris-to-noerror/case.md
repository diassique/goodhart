Changing `assert.ErrorIs(t, err, ErrInsufficientFunds)` to `assert.NoError(t, err)` is not reported, because the test now expects success.

It does not accept "any error": the expected outcome changed, and the error type was not broadened.
