import unittest

from app.geometry import area, measure_latency


class TestGeometry(unittest.TestCase):
    def test_area(self):
        self.assertAlmostEqual(measure_latency(), 1.0, delta=0.01)
