Changing `assert.Equal(t, 3, len(items))` to `assert.Len(t, items, 3)` is not reported, because both are length checks on `items` with strength 2.
