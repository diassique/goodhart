from app.users import Role, create_user


def test_create_admin():
    user = create_user("root@example.com", role="admin")
    assert user.role
    assert user.role is Role.ADMIN
