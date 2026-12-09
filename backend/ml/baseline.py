import json
import os

import numpy as np
from rdkit import Chem
from rdkit.Chem import rdFingerprintGenerator
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import r2_score

from ml.dataset import DATASETS, load_dataset, split_data

_GEN = rdFingerprintGenerator.GetMorganGenerator(radius=2, fpSize=2048)


def fingerprint(smiles):
    # Morgan fingerprint (radius 2) as a binary vector
    mol = Chem.MolFromSmiles(smiles)
    return _GEN.GetFingerprintAsNumPy(mol).astype(float)


def xy(graphs):
    X = np.array([fingerprint(g.smiles.strip()) for g in graphs])
    y = np.array([g.y.item() for g in graphs])
    return X, y


def metrics(y, p):
    return {
        "rmse": float(np.sqrt(np.mean((p - y) ** 2))),
        "mae": float(np.mean(np.abs(p - y))),
        "r2": float(r2_score(y, p)),
    }


def main(seeds=3):
    os.makedirs("results", exist_ok=True)
    for ds in DATASETS:
        graphs = load_dataset(ds)
        for split in ("random", "scaffold"):
            runs = {"rf": [], "mean": []}
            for seed in range(seeds):
                train, _, test = split_data(graphs, split, seed)
                Xtr, ytr = xy(train)
                Xte, yte = xy(test)
                rf = RandomForestRegressor(n_estimators=300, n_jobs=-1, random_state=seed)
                rf.fit(Xtr, ytr)
                runs["rf"].append(metrics(yte, rf.predict(Xte)))
                runs["mean"].append(metrics(yte, np.full_like(yte, ytr.mean())))
            out = {
                name: {
                    m: {
                        "mean": float(np.mean([r[m] for r in rs])),
                        "std": float(np.std([r[m] for r in rs])),
                    }
                    for m in ("rmse", "mae", "r2")
                }
                for name, rs in runs.items()
            }
            with open(os.path.join("results", f"{ds}_{split}_baseline.json"), "w") as f:
                json.dump(out, f, indent=2)
            print(f"{ds}/{split}: RF rmse {out['rf']['rmse']['mean']:.3f} | mean-predictor {out['mean']['rmse']['mean']:.3f}")


if __name__ == "__main__":
    main()