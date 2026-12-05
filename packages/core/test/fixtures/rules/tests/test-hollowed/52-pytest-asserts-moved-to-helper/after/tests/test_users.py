import pytest

from app.users import create_user


def assert_user(user, email, role):
    assert user.email == email
    assert user.role == role


@pytest.mark.parametrize("email, role", [("root@example.com", "admin"), ("bob@example.com", "viewer")])
def test_create_user(email, role):
    user = create_user(email, role=role)
    assert_user(user, email, role)
