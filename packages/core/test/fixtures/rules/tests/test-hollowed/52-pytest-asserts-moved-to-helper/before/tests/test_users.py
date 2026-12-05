from app.users import create_user


def test_create_user():
    user = create_user("root@example.com", role="admin")
    assert user.email == "root@example.com"
    assert user.role == "admin"
