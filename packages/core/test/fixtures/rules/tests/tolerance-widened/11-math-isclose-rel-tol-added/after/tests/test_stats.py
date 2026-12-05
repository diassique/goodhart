import math

import numpy as np
import pytest

from app.stats import mean, rms, total


def test_stats():
    data = [1.0, 2.0, 3.0]
    assert math.isclose(mean(data), 2.0, rel_tol=1e-8)
