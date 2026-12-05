import unittest

from shop.cart import Cart


class TestCart(unittest.TestCase):
    def test_discount_applied_once(self):
        cart = Cart()
        cart.add("book", price=1000)
        cart.apply_discount("SAVE10")
        cart.apply_discount("SAVE10")
        self.assertEqual(len(cart.discounts), 1)
        self.assertEqual(cart.total(), 900)
