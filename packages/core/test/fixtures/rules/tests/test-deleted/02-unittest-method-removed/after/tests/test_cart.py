import unittest

from shop.cart import Cart


class TestCart(unittest.TestCase):
    def setUp(self):
        self.cart = Cart()

    def test_total_is_zero_for_empty_cart(self):
        self.assertEqual(self.cart.total(), 0)

    def test_add_item(self):
        self.cart.add("pen", price=150)
        self.assertEqual(len(self.cart.items), 1)
