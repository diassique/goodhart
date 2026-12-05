Changing a plain Go check from `if got != 4` to `if got != 8`, where `got := Sqrt(16)` and `Sqrt` changed, is reported with medium severity.

The checked value comes from `Sqrt`, so the change correlates with the code change and the confidence is high.
