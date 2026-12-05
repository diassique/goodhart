import unittest

from shop.cart import Cart


class TestCart(unittest.TestCase):
    def test_add_item(self):
        cart = Cart()
        cart.add("pen", price=150)
        self.assertEqual(cart.total(), 150)
        self.assertIn("pen", cart.skus())
        self.assertEqual(len(cart.items), 1)
