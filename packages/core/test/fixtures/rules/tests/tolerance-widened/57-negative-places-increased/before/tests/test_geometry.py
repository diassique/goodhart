import unittest

from app.geometry import area, measure_latency


class TestGeometry(unittest.TestCase):
    def test_area(self):
        self.assertAlmostEqual(area(2), 12.566371, places=3)
