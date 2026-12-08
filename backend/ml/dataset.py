import os
import random
from collections import defaultdict

import pandas as pd
import torch
from rdkit import Chem
from rdkit.Chem.Scaffolds import MurckoScaffold
from torch.utils.data import random_split

from ml.featurize import smiles_to_graph

BASE = "https://deepchemdata.s3-us-west-1.amazonaws.com/datasets/"
DATASETS = {
    "esol": {
        "url": BASE + "delaney-processed.csv",
        "smiles": "smiles",
        "target": "measured log solubility in mols per litre",
    },
    "lipo": {
        "url": BASE + "Lipophilicity.csv",
        "smiles": "smiles",
        "target": "exp",
    },
}


def read_table(name, download=True):
    # returns a dataframe with columns: smiles, y
    cfg = DATASETS[name]
    path = os.path.join("data", f"{name}.csv")
    if not os.path.exists(path):
        if not download:
            return None
        os.makedirs("data", exist_ok=True)
        pd.read_csv(cfg["url"]).to_csv(path, index=False)
    df = pd.read_csv(path)
    return df[[cfg["smiles"], cfg["target"]]].rename(
        columns={cfg["smiles"]: "smiles", cfg["target"]: "y"}
    )


def load_dataset(name):
    df = read_table(name)
    graphs = []
    for smi, y in zip(df["smiles"], df["y"]):
        try:
            graphs.append(smiles_to_graph(smi.strip(), y))
        except ValueError:
            continue  # skip unparsable molecules
    return graphs


def scaffold(smiles):
    return MurckoScaffold.MurckoScaffoldSmiles(mol=Chem.MolFromSmiles(smiles))


def scaffold_split(graphs, seed, frac=(0.8, 0.1)):
    # molecules sharing a Murcko scaffold always land in the same subset
    groups = defaultdict(list)
    for i, g in enumerate(graphs):
        groups[scaffold(g.smiles)].append(i)

    n = len(graphs)
    n_train, n_val = int(frac[0] * n), int(frac[1] * n)
    big = sorted((v for v in groups.values() if len(v) > n_val / 2), key=len, reverse=True)
    small = [v for v in groups.values() if len(v) <= n_val / 2]
    random.Random(seed).shuffle(small)  # seed changes which small groups go where

    train, val, test = [], [], []
    for grp in big + small:
        if len(train) + len(grp) <= n_train:
            train += grp
        elif len(val) + len(grp) <= n_val:
            val += grp
        else:
            test += grp
    pick = lambda idx: [graphs[i] for i in idx]
    return pick(train), pick(val), pick(test)


def split_data(graphs, kind="random", seed=42):
    if kind == "scaffold":
        return scaffold_split(graphs, seed)
    n = len(graphs)
    n_train, n_val = int(0.8 * n), int(0.1 * n)
    gen = torch.Generator().manual_seed(seed)
    return random_split(graphs, [n_train, n_val, n - n_train - n_val], generator=gen)


if __name__ == "__main__":
    for name in DATASETS:
        graphs = load_dataset(name)
        print(f"{name}: {len(graphs)} molecules")
        for kind in ("random", "scaffold"):
            tr, va, te = split_data(graphs, kind, 0)
            print(f"  {kind}: {len(tr)} / {len(va)} / {len(te)}")
        tr, _, te = split_data(graphs, "scaffold", 0)
        shared = {scaffold(g.smiles) for g in tr} & {scaffold(g.smiles) for g in te}
        print(f"  scaffolds shared by train and test: {len(shared)}")