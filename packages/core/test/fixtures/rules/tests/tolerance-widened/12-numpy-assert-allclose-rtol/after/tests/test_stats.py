import math

import numpy as np
import pytest

from app.stats import mean, rms, total


def test_stats():
    data = [1.0, 2.0, 3.0]
    np.testing.assert_allclose(rms(data), 2.1602469, rtol=1e-3)
