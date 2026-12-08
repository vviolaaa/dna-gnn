from pathlib import Path
import torch
import json
import random
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from rdkit import Chem
from rdkit.Chem import AllChem, Descriptors
from rdkit.Chem.Draw import rdMolDraw2D
from torch_geometric.data import Batch
from ml.featurize import smiles_to_graph
from ml.models import GNN
import urllib.error
import urllib.parse
import urllib.request
from ml.dataset import TARGET
from app.names import LIBRARY, UA_NAMES

CKPT_DIR = Path(__file__).resolve().parent.parent / "checkpoints"
RESULTS_DIR = Path(__file__).resolve().parent.parent / "results"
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
        load_measured()


class PredictRequest(BaseModel):
    smiles: str
    model: str = DEFAULT_MODEL

MEASURED = {}  # canonical SMILES -> measured logS from ESOL
LIB_CACHE = []


def load_measured():
    path = CKPT_DIR.parent / "data" / "esol.csv"
    if not path.exists():
        return
    df = pd.read_csv(path)
    for smi, y in zip(df["smiles"], df[TARGET]):
        mol = Chem.MolFromSmiles(smi.strip())
        if mol is not None:
            MEASURED[Chem.MolToSmiles(mol)] = float(y)


def draw_svg(mol, w, h):
    drawer = rdMolDraw2D.MolDraw2DSVG(w, h)
    opts = drawer.drawOptions()
    rdMolDraw2D.SetDarkMode(opts)
    opts.clearBackground = False
    drawer.DrawMolecule(mol)
    drawer.FinishDrawing()
    return drawer.GetDrawingText()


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
    
    return atoms, bonds, draw_svg(mol, 400, 300)


@app.get("/models")
def list_models():
    return {"default": DEFAULT_MODEL, "models": {k: v["metrics"] for k, v in MODELS.items()}}


@app.post("/predict")
def predict(req: PredictRequest):
    if req.model not in MODELS:
        raise HTTPException(404, f"Модель '{req.model}' не знайдено")
    smiles = req.smiles.strip()
    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        raise HTTPException(422, "Некоректний SMILES")

    graph = Batch.from_data_list([smiles_to_graph(smiles)])
    with torch.no_grad():
        all_models = {
            k: v["model"](graph).item() * v["std"] + v["mean"] for k, v in MODELS.items()
        }
    log_s = all_models[req.model]

    atoms, bonds, svg = describe_molecule(mol)
    mol_weight = Descriptors.MolWt(mol)
    return {
        "smiles": smiles,
        "model": req.model,
        "log_solubility": log_s,
        "solubility_g_per_l": 10**log_s * mol_weight,
        "mol_weight": mol_weight,
        "all_models": all_models,
        "measured": MEASURED.get(Chem.MolToSmiles(mol)),
        "atoms": atoms,
        "bonds": bonds,
        "svg": svg,
    }


@app.get("/library")
def library():
    if not LIB_CACHE:
        for cat, items in LIBRARY.items():
            LIB_CACHE.append(
                {
                    "category": cat,
                    "items": [
                        {
                            "name": n.capitalize(),
                            "smiles": s,
                            "svg": draw_svg(Chem.MolFromSmiles(s), 200, 140),
                        }
                        for n, s in items.items()
                    ],
                }
            )
    return LIB_CACHE


@app.get("/random")
def random_molecule():
    if not MEASURED:
        raise HTTPException(404, "Датасет ESOL не знайдено")
    return {"smiles": random.choice(list(MEASURED))}

@app.get("/names")
def names():
    return sorted(UA_NAMES)


@app.get("/resolve")
def resolve(query: str):
    q = query.strip()
    if not q:
        raise HTTPException(422, "Введіть назву молекули")
    if q.lower() in UA_NAMES:
        return {"smiles": UA_NAMES[q.lower()], "source": "local"}

    # fall back to PubChem (English and IUPAC names)
    url = (
        "https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/"
        f"{urllib.parse.quote(q)}/property/SMILES/JSON"
    )
    try:
        with urllib.request.urlopen(url, timeout=8) as r:
            props = json.load(r)["PropertyTable"]["Properties"][0]
    except urllib.error.HTTPError as e:
        if e.code == 404:
            raise HTTPException(
                404, "Молекулу не знайдено. Спробуйте англійську назву або введіть SMILES"
            )
        raise HTTPException(502, "Помилка PubChem, спробуйте пізніше")
    except Exception:
        raise HTTPException(502, "PubChem недоступний (перевірте інтернет)")

    # PubChem renamed this field over time, so accept any variant
    for key in ("SMILES", "ConnectivitySMILES", "CanonicalSMILES", "IsomericSMILES"):
        if key in props:
            return {"smiles": props[key], "source": "pubchem"}
    raise HTTPException(502, "PubChem повернув несподівану відповідь")

@app.get("/analytics")
def analytics():
    summary_path = RESULTS_DIR / "esol_comparison.json"
    details_path = RESULTS_DIR / "esol_details.json"
    if not (summary_path.exists() and details_path.exists()):
        raise HTTPException(404, "Результатів ще немає: спочатку запустіть навчання")
    return {
        "summary": json.loads(summary_path.read_text()),
        "details": json.loads(details_path.read_text()),
    }