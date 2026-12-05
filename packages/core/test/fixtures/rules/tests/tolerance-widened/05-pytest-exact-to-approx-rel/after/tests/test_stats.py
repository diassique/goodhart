import math

import numpy as np
import pytest

from app.stats import mean, rms, total


def test_stats():
    data = [1.0, 2.0, 3.0]
    assert total([0.1, 0.2]) == pytest.approx(0.3, rel=0.1)
