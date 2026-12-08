import argparse
import json
import os

import numpy as np
import torch
import torch.nn.functional as F
from sklearn.metrics import r2_score
from torch_geometric.loader import DataLoader

from ml.dataset import DATASETS, load_dataset, split_data
from ml.models import GNN

DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")
MODELS = ["gcn", "gat", "gin", "gine"]


def metrics(y, p):
    return {
        "rmse": float(np.sqrt(np.mean((p - y) ** 2))),
        "mae": float(np.mean(np.abs(p - y))),
        "r2": float(r2_score(y, p)),
    }


@torch.no_grad()
def predict_all(model, loader, mean, std):
    model.eval()
    smiles, preds, ys = [], [], []
    for batch in loader:
        smiles += list(batch.smiles)
        batch = batch.to(DEVICE)
        preds.append(model(batch).cpu() * std + mean)
        ys.append(batch.y.cpu())
    return smiles, torch.cat(ys).numpy().ravel(), torch.cat(preds).numpy().ravel()


def evaluate(model, loader, mean, std):
    _, y, p = predict_all(model, loader, mean, std)
    return metrics(y, p)


def run(kind, graphs, seed, epochs, split, lr=1e-3, batch_size=64):
    torch.manual_seed(seed)
    train, val, test = split_data(graphs, split, seed)

    # target normalization uses train statistics only
    y_train = torch.cat([d.y for d in train])
    mean, std = y_train.mean().item(), y_train.std().item()

    train_loader = DataLoader(train, batch_size=batch_size, shuffle=True)
    val_loader = DataLoader(val, batch_size=batch_size)
    test_loader = DataLoader(test, batch_size=batch_size)

    config = {
        "kind": kind,
        "in_dim": graphs[0].x.shape[1],
        "edge_dim": graphs[0].edge_attr.shape[1],
        "hidden": 128,
        "layers": 3,
        "dropout": 0.1,
    }
    model = GNN(**config).to(DEVICE)
    opt = torch.optim.Adam(model.parameters(), lr=lr, weight_decay=1e-5)
    sched = torch.optim.lr_scheduler.ReduceLROnPlateau(opt, factor=0.5, patience=15)

    history = {"train_loss": [], "val_rmse": []}
    best_val, best_state = float("inf"), None
    for _ in range(epochs):
        model.train()
        total = 0.0
        for batch in train_loader:
            batch = batch.to(DEVICE)
            opt.zero_grad()
            loss = F.mse_loss(model(batch), (batch.y - mean) / std)
            loss.backward()
            opt.step()
            total += loss.item() * batch.num_graphs
        val_rmse = evaluate(model, val_loader, mean, std)["rmse"]
        sched.step(val_rmse)
        history["train_loss"].append(total / len(train))
        history["val_rmse"].append(val_rmse)
        if val_rmse < best_val:
            best_val = val_rmse
            best_state = {k: v.clone() for k, v in model.state_dict().items()}

    model.load_state_dict(best_state)
    smiles, y, p = predict_all(model, test_loader, mean, std)
    return {
        "val_rmse": best_val,
        "test": metrics(y, p),
        "history": history,
        "preds": [
            {"smiles": s.strip(), "y": float(a), "pred": float(b)}
            for s, a, b in zip(smiles, y, p)
        ],
        "ckpt": {"state": best_state, "config": config, "mean": mean, "std": std},
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--epochs", type=int, default=150)
    ap.add_argument("--seeds", type=int, default=3)
    ap.add_argument("--models", nargs="+", default=MODELS)
    ap.add_argument("--datasets", nargs="+", default=["esol"], choices=list(DATASETS))
    ap.add_argument("--splits", nargs="+", default=["random"], choices=["random", "scaffold"])
    args = ap.parse_args()

    os.makedirs("checkpoints", exist_ok=True)
    os.makedirs("results", exist_ok=True)

    for ds in args.datasets:
        graphs = load_dataset(ds)
        for split in args.splits:
            print(f"\n=== {ds} / {split} split ===")
            summary, details = {}, {}
            for kind in args.models:
                runs = []
                for seed in range(args.seeds):
                    r = run(kind, graphs, seed, args.epochs, split)
                    runs.append(r)
                    print(f"{kind} seed {seed}: val {r['val_rmse']:.3f} | test rmse {r['test']['rmse']:.3f}")

                summary[kind] = {
                    m: {
                        "mean": float(np.mean([r["test"][m] for r in runs])),
                        "std": float(np.std([r["test"][m] for r in runs])),
                    }
                    for m in ("rmse", "mae", "r2")
                }
                best = min(runs, key=lambda r: r["val_rmse"])
                details[kind] = {"history": best["history"], "preds": best["preds"]}
                # the API serves models trained on the random split
                if split == "random":
                    best["ckpt"]["metrics"] = summary[kind]
                    torch.save(best["ckpt"], os.path.join("checkpoints", f"{ds}_{kind}.pt"))

            with open(os.path.join("results", f"{ds}_{split}_comparison.json"), "w") as f:
                json.dump(summary, f, indent=2)
            with open(os.path.join("results", f"{ds}_{split}_details.json"), "w") as f:
                json.dump(details, f)

            print("\nmodel | RMSE | MAE | R2")
            for kind, s in summary.items():
                print(
                    f"{kind:5s} | {s['rmse']['mean']:.3f}±{s['rmse']['std']:.3f}"
                    f" | {s['mae']['mean']:.3f}±{s['mae']['std']:.3f}"
                    f" | {s['r2']['mean']:.3f}±{s['r2']['std']:.3f}"
                )


if __name__ == "__main__":
    main()