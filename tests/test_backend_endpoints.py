from fastapi.testclient import TestClient
def test_sport_config_endpoint():
    from app.main import app

    client = TestClient(app)
    resp = client.get("/api/sport/football/config")
    assert resp.status_code == 200
    data = resp.json()
    assert "key_moments" in data
    assert "cue_texts" in data
