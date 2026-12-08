import pytest
from fastapi.testclient import TestClient

from app.main import app
from ml.dataset import scaffold, split_data
from ml.featurize import smiles_to_graph


def test_graph_shape_ethanol():
    g = smiles_to_graph("CCO")
    assert g.x.shape == (3, 35)
    assert g.edge_index.shape == (2, 4)  # 2 bonds, both directions
    assert g.edge_attr.shape == (4, 7)


def test_single_atom_has_no_edges():
    g = smiles_to_graph("C")
    assert g.edge_index.shape == (2, 0)
    assert g.edge_attr.shape == (0, 7)


def test_invalid_smiles_raises():
    with pytest.raises(ValueError):
        smiles_to_graph("abc123")


def test_target_is_stored():
    assert smiles_to_graph("CCO", 1.5).y.item() == 1.5


def test_scaffold_split_has_no_leakage():
    smiles = ["c1ccccc1C", "c1ccccc1CC", "C1CCCCC1O", "C1CCCCC1N", "CCO", "CCN",
              "c1ccncc1", "c1ccncc1C", "C1CCOC1", "C1CCOC1C"] * 3
    graphs = [smiles_to_graph(s, 0.0) for s in smiles]
    train, val, test = split_data(graphs, "scaffold", 0)
    tr = {scaffold(g.smiles) for g in train}
    te = {scaffold(g.smiles) for g in test}
    assert not tr & te


def test_api_validation():
    with TestClient(app) as client:
        assert client.post("/predict", json={"smiles": "abc123"}).status_code in (404, 422)
        r = client.get("/resolve", params={"query": "етанол"})
        assert r.status_code == 200 and r.json()["smiles"] == "CCO"


def test_api_predict_ethanol():
    with TestClient(app) as client:
        r = client.post("/predict", json={"smiles": "CCO"})
        if r.status_code == 404:
            pytest.skip("checkpoints are not trained yet")
        body = r.json()
        assert len(body["atoms"]) == 3
        assert "esol" in body["properties"]