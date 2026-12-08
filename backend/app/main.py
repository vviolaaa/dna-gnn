import json
import random
import urllib.error
import urllib.parse
import urllib.request
import pandas as pd
from pathlib import Path
from torch_geometric.data import Data

import torch
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from rdkit import Chem
from rdkit.Chem import AllChem, Descriptors
from rdkit.Chem.Draw import rdMolDraw2D
from torch_geometric.data import Batch

from app.names import LIBRARY, UA_NAMES
from ml.dataset import DATASETS, read_table
from ml.featurize import smiles_to_graph
from ml.models import GNN
from app import db

ROOT = Path(__file__).resolve().parent.parent
CKPT_DIR = ROOT / "checkpoints"
RESULTS_DIR = ROOT / "results"
DEFAULT_MODEL = "gine"

app = FastAPI(title="mol-gnn API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],  # Vite dev server
    allow_methods=["*"],
    allow_headers=["*"],
)

MODELS = {}    # dataset -> kind -> loaded model
MEASURED = {}  # dataset -> canonical SMILES -> measured value
LIB_CACHE = []
ESOL_NAMES = {}  # canonical SMILES -> compound name from ESOL
PUBCHEM_CACHE = {}


@app.on_event("startup")
def load_models():
    db.init()

    # checkpoint files are named <dataset>_<kind>.pt
    for path in CKPT_DIR.glob("*.pt"):
        ds, _, kind = path.stem.partition("_")
        if ds not in DATASETS or not kind:
            continue
        ckpt = torch.load(path, map_location="cpu")
        model = GNN(**ckpt["config"])
        model.load_state_dict(ckpt["state"])
        model.eval()
        MODELS.setdefault(ds, {})[kind] = {
            "model": model,
            "mean": ckpt["mean"],
            "std": ckpt["std"],
            "metrics": ckpt.get("metrics"),
        }
    load_measured()


def load_measured():
    for ds in DATASETS:
        df = read_table(ds, download=False)
        if df is None:
            continue
        table = MEASURED.setdefault(ds, {})
        for smi, y in zip(df["smiles"], df["y"]):
            mol = Chem.MolFromSmiles(smi.strip())
            if mol is not None:
                table[Chem.MolToSmiles(mol)] = float(y)

        path = ROOT / "data" / "esol.csv"
    if path.exists():
        df = pd.read_csv(path)
        for smi, name in zip(df["smiles"], df["Compound ID"]):
            mol = Chem.MolFromSmiles(smi.strip())
            if mol is not None:
                ESOL_NAMES[Chem.MolToSmiles(mol)] = str(name)


class PredictRequest(BaseModel):
    smiles: str
    model: str = DEFAULT_MODEL


def draw_svg(mol, w, h):
    drawer = rdMolDraw2D.MolDraw2DSVG(w, h)
    opts = drawer.drawOptions()
    rdMolDraw2D.SetDarkMode(opts)
    opts.clearBackground = False  # transparent, so the glass card shows through
    drawer.DrawMolecule(mol)
    drawer.FinishDrawing()
    return drawer.GetDrawingText()

def draw_explained(mol, contribs, w=400, h=300):
    # color atoms by contribution: cyan raises the value, pink lowers it
    peak = max(abs(c) for c in contribs) or 1.0
    bg = (0.08, 0.07, 0.12)
    colors, radii = {}, {}
    for i, c in enumerate(contribs):
        t = min(1.0, abs(c) / peak)
        base = (0.43, 0.95, 1.0) if c >= 0 else (1.0, 0.48, 0.85)
        k = 0.2 + 0.8 * t  # blend towards the dark background for weak atoms
        colors[i] = tuple(bg[j] + (base[j] - bg[j]) * k for j in range(3))
        radii[i] = 0.25 + 0.25 * t
    drawer = rdMolDraw2D.MolDraw2DSVG(w, h)
    opts = drawer.drawOptions()
    rdMolDraw2D.SetDarkMode(opts)
    opts.clearBackground = False
    drawer.DrawMolecule(
        mol,
        highlightAtoms=list(range(mol.GetNumAtoms())),
        highlightAtomColors=colors,
        highlightAtomRadii=radii,
    )
    drawer.FinishDrawing()
    return drawer.GetDrawingText()


def describe_molecule(mol):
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
    return {
        "default": DEFAULT_MODEL,
        "datasets": {
            ds: {"models": {k: v["metrics"] for k, v in ms.items()}}
            for ds, ms in MODELS.items()
        },
    }

def find_name(canon):
    # 1) local library (Ukrainian), 2) ESOL (English), 3) PubChem by SMILES
    for n, s in UA_NAMES.items():
        m = Chem.MolFromSmiles(s)
        if m is not None and Chem.MolToSmiles(m) == canon:
            return n.capitalize()
    if canon in ESOL_NAMES:
        return ESOL_NAMES[canon]
    if canon in PUBCHEM_CACHE:
        return PUBCHEM_CACHE[canon]

    name = None
    try:
        url = (
            "https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/smiles/"
            f"{urllib.parse.quote(canon, safe='')}/property/Title/JSON"
        )
        with urllib.request.urlopen(url, timeout=4) as r:
            name = json.load(r)["PropertyTable"]["Properties"][0].get("Title")
    except Exception:
        pass  # offline or unknown molecule: show no name
    PUBCHEM_CACHE[canon] = name
    return name


@app.post("/predict")
def predict(req: PredictRequest):
    if not MODELS or any(req.model not in ms for ms in MODELS.values()):
        raise HTTPException(404, f"Модель '{req.model}' не знайдено")
    smiles = req.smiles.strip()
    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        raise HTTPException(422, "Некоректний SMILES")

    graph = Batch.from_data_list([smiles_to_graph(smiles)])
    canon = Chem.MolToSmiles(mol)
    props = {}
    with torch.no_grad():
        for ds, ms in MODELS.items():
            all_models = {k: v["model"](graph).item() * v["std"] + v["mean"] for k, v in ms.items()}
            props[ds] = {
                "value": all_models[req.model],
                "all_models": all_models,
                "measured": MEASURED.get(ds, {}).get(canon),
            }

    atoms, bonds, svg = describe_molecule(mol)
    name = find_name(canon)
    db.add(
        smiles,
        name,
        req.model,
        props.get("esol", {}).get("value"),
        props.get("lipo", {}).get("value"),
        Descriptors.MolWt(mol),
    )

    return {
        "smiles": smiles,
        "name": name,
        "model": req.model,
        "mol_weight": Descriptors.MolWt(mol),
        "crippen_logp": Descriptors.MolLogP(mol),  # empirical reference, no ML
        "properties": props,
        "atoms": atoms,
        "bonds": bonds,
        "svg": svg,
    }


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
    pool = MEASURED.get("esol") or next(iter(MEASURED.values()), None)
    if not pool:
        raise HTTPException(404, "Датасет не знайдено")
    return {"smiles": random.choice(list(pool))}


@app.get("/analytics/summary")
def analytics_summary():
    # {dataset: {split: {model: metrics}}} for every finished experiment
    out = {}
    for p in RESULTS_DIR.glob("*_*_comparison.json"):
        parts = p.stem.split("_")
        if len(parts) != 3 or parts[0] not in DATASETS or parts[1] not in ("random", "scaffold"):
            continue  # ignore files with unexpected names
        out.setdefault(parts[0], {})[parts[1]] = json.loads(p.read_text())
    if not out:
        raise HTTPException(404, "Результатів ще немає: спочатку запустіть навчання")
    return out


@app.get("/analytics/details")
def analytics_details(dataset: str, split: str):
    if dataset not in DATASETS or split not in ("random", "scaffold"):
        raise HTTPException(422, "Невідомий датасет або розбиття")
    path = RESULTS_DIR / f"{dataset}_{split}_details.json"
    if not path.exists():
        raise HTTPException(404, "Результатів для цього експерименту ще немає")
    return json.loads(path.read_text())


@app.get("/history")
def history(limit: int = 200):
    return db.recent(limit)


@app.delete("/history/{item_id}")
def history_delete(item_id: int):
    db.delete(item_id)
    return {"ok": True}


@app.delete("/history")
def history_clear():
    db.clear()
    return {"ok": True}

class ExplainRequest(BaseModel):
    smiles: str
    model: str = DEFAULT_MODEL
    dataset: str = "esol"


@app.post("/explain")
def explain(req: ExplainRequest):
    ms = MODELS.get(req.dataset)
    if not ms or req.model not in ms:
        raise HTTPException(404, "Модель не знайдено")
    smiles = req.smiles.strip()
    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        raise HTTPException(422, "Некоректний SMILES")
    n = mol.GetNumAtoms()
    if n < 2:
        raise HTTPException(422, "Молекула надто мала для пояснення")

    g = smiles_to_graph(smiles)
    base = Data(x=g.x, edge_index=g.edge_index, edge_attr=g.edge_attr)
    # the full molecule first, then n variants with one atom removed
    variants = [base] + [
        base.subgraph(torch.tensor([j for j in range(n) if j != i])) for i in range(n)
    ]
    m = ms[req.model]
    with torch.no_grad():
        out = m["model"](Batch.from_data_list(variants)).view(-1) * m["std"] + m["mean"]
    full = out[0].item()
    contribs = [full - out[i + 1].item() for i in range(n)]

    return {
        "dataset": req.dataset,
        "prediction": full,
        "contributions": contribs,
        "svg": draw_explained(mol, contribs),
    }