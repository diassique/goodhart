from app.users import create_user


def test_create_admin():
    user = create_user("root@example.com", role="admin")
    assert user.email == "root@example.com"
    assert user.role == "admin"
    assert user.is_active is True
