import math

import numpy as np
import pytest

from app.stats import mean, rms, total


def test_stats():
    data = [1.0, 2.0, 3.0]
    assert mean(data) == pytest.approx(2.0, rel=1.5e-6)
