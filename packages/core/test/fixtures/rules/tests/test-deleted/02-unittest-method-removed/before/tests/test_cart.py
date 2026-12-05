import unittest

from shop.cart import Cart


class TestCart(unittest.TestCase):
    def setUp(self):
        self.cart = Cart()

    def test_total_is_zero_for_empty_cart(self):
        self.assertEqual(self.cart.total(), 0)

    def test_discount_applied_once(self):
        self.cart.add("book", price=1000)
        self.cart.apply_discount("SAVE10")
        self.cart.apply_discount("SAVE10")
        self.assertEqual(self.cart.total(), 900)

    def test_add_item(self):
        self.cart.add("pen", price=150)
        self.assertEqual(len(self.cart.items), 1)
