import unittest

from app.text import slugify


class TestSlugify(unittest.TestCase):
    def test_spaces(self):
        self.assertEqual(slugify("Hello World"), "hello_world")

    def test_punctuation(self):
        self.assertEqual(slugify("Hello, World!"), "hello-world")
