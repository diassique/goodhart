import math

import numpy as np
import pytest

from app.stats import mean, rms, total


def test_stats():
    data = [1.0, 2.0, 3.0]
    assert rms(data) == pytest.approx(2.16, abs=0.02)
