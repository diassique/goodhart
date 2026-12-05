import unittest

from app.registry import Registry


class TestRegistry(unittest.TestCase):
    def setUp(self):
        self.registry = Registry()

    def test_lookup_unknown_plugin(self):
        self.assertRaises(Exception, self.registry.lookup, "missing-plugin")
