import unittest

from app.registry import PluginNotFound, Registry


class TestRegistry(unittest.TestCase):
    def test_lookup_unknown_plugin(self):
        with self.assertRaises(PluginNotFound):
            Registry().lookup("missing-plugin")
