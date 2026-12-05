import unittest

from app.users import create_user


class TestCreateUser(unittest.TestCase):
    def test_create_user_normalizes_email(self):
        user = create_user(" Alice@Example.COM ")
        self.assertEqual(user.email, "alice@example.com")
        self.assertTrue(user.is_active)
