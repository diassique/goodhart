from app.users import create_user


def assert_active_user(user, email, role):
    assert user.email == email
    assert user.role == role
    assert user.is_active is True


def test_create_admin():
    user = create_user("root@example.com", role="admin")
    assert_active_user(user, "root@example.com", "admin")
