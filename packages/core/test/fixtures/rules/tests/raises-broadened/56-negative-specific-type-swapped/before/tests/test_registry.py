import unittest

from app.registry import Registry


class TestRegistry(unittest.TestCase):
    def test_lookup_unknown_plugin(self):
        with self.assertRaises(KeyError):
            Registry().lookup("missing-plugin")
