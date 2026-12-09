from app.units import convert


def test_km():
    query = "1 km in m"
    assert convert(query) == "1000 m"


def test_mi():
    query = "1 mi in km"
    assert convert(query) == "1.609 km"
