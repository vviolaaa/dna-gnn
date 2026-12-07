import os

import pandas as pd
import torch
from torch.utils.data import random_split

from ml.featurize import smiles_to_graph

URL = "https://deepchemdata.s3-us-west-1.amazonaws.com/datasets/delaney-processed.csv"
CSV_PATH = os.path.join("data", "esol.csv")
TARGET = "measured log solubility in mols per litre"


def load_esol():
    os.makedirs("data", exist_ok=True)
    if not os.path.exists(CSV_PATH):
        pd.read_csv(URL).to_csv(CSV_PATH, index=False)
    df = pd.read_csv(CSV_PATH)

    graphs = []
    for smi, y in zip(df["smiles"], df[TARGET]):
        try:
            graphs.append(smiles_to_graph(smi, y))
        except ValueError:
            continue  # skip unparsable molecules
    return graphs


def split_esol(graphs, seed=42):
    n = len(graphs)
    n_train, n_val = int(0.8 * n), int(0.1 * n)
    gen = torch.Generator().manual_seed(seed)
    return random_split(graphs, [n_train, n_val, n - n_train - n_val], generator=gen)


if __name__ == "__main__":
    graphs = load_esol()
    train, val, test = split_esol(graphs)
    g = graphs[0]
    print(f"molecules: {len(graphs)}")
    print(f"split: {len(train)} / {len(val)} / {len(test)}")
    print(f"node features: {g.x.shape[1]}, edge features: {g.edge_attr.shape[1]}")
    print(g)