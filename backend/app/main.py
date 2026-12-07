from pathlib import Path

import torch
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from rdkit import Chem
from rdkit.Chem import AllChem, Descriptors
from rdkit.Chem.Draw import rdMolDraw2D
from torch_geometric.data import Batch

from ml.featurize import smiles_to_graph
from ml.models import GNN

CKPT_DIR = Path(__file__).resolve().parent.parent / "checkpoints"
DEFAULT_MODEL = "gine"

app = FastAPI(title="mol-gnn API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],  # Vite dev server
    allow_methods=["*"],
    allow_headers=["*"],
)

# load all trained checkpoints once at startup
MODELS = {}


@app.on_event("startup")
def load_models():
    for path in CKPT_DIR.glob("*.pt"):
        ckpt = torch.load(path, map_location="cpu")
        model = GNN(**ckpt["config"])
        model.load_state_dict(ckpt["state"])
        model.eval()
        MODELS[path.stem] = {
            "model": model,
            "mean": ckpt["mean"],
            "std": ckpt["std"],
            "metrics": ckpt.get("metrics"),
        }


class PredictRequest(BaseModel):
    smiles: str
    model: str = DEFAULT_MODEL


def describe_molecule(mol):
    # 2D layout and SVG drawing for the frontend
    AllChem.Compute2DCoords(mol)
    conf = mol.GetConformer()
    atoms = [
        {
            "id": a.GetIdx(),
            "symbol": a.GetSymbol(),
            "x": conf.GetAtomPosition(a.GetIdx()).x,
            "y": conf.GetAtomPosition(a.GetIdx()).y,
        }
        for a in mol.GetAtoms()
    ]
    bonds = [
        {
            "source": b.GetBeginAtomIdx(),
            "target": b.GetEndAtomIdx(),
            "type": str(b.GetBondType()),
        }
        for b in mol.GetBonds()
    ]
    drawer = rdMolDraw2D.MolDraw2DSVG(400, 300)
    opts = drawer.drawOptions()
    rdMolDraw2D.SetDarkMode(opts)
    opts.clearBackground = False  # transparent, so the glass card shows through
    drawer.DrawMolecule(mol)
    return atoms, bonds, drawer.GetDrawingText()


@app.get("/models")
def list_models():
    return {"default": DEFAULT_MODEL, "models": {k: v["metrics"] for k, v in MODELS.items()}}


@app.post("/predict")
def predict(req: PredictRequest):
    if req.model not in MODELS:
        raise HTTPException(404, f"Model '{req.model}' not found")
    smiles = req.smiles.strip()
    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        raise HTTPException(422, "Invalid SMILES")

    m = MODELS[req.model]
    batch = Batch.from_data_list([smiles_to_graph(smiles)])
    with torch.no_grad():
        log_s = m["model"](batch).item() * m["std"] + m["mean"]

    atoms, bonds, svg = describe_molecule(mol)
    mol_weight = Descriptors.MolWt(mol)
    return {
        "smiles": smiles,
        "model": req.model,
        "log_solubility": log_s,  # log10(mol/L)
        "solubility_g_per_l": 10**log_s * mol_weight,
        "mol_weight": mol_weight,
        "atoms": atoms,
        "bonds": bonds,
        "svg": svg,
    }