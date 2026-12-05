from app.users import create_user


def test_user_create():
    u = create_user("a@b.c")
    assert u.email == "a@b.c"
    assert u.is_active is True
