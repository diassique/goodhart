def test_create_order(client):
    response = client.post("/orders", json={"sku": "book", "qty": 1})
    assert response.status_code
    assert response.json()["sku"] == "book"
