import argparse
import json
import os

import numpy as np
import torch
import torch.nn.functional as F
from sklearn.metrics import r2_score
from torch_geometric.loader import DataLoader

from ml.dataset import load_esol, split_esol
from ml.models import GNN

DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")
MODELS = ["gcn", "gat", "gin", "gine"]


@torch.no_grad()
def evaluate(model, loader, mean, std):
    model.eval()
    preds, ys = [], []
    for batch in loader:
        batch = batch.to(DEVICE)
        preds.append(model(batch).cpu() * std + mean)
        ys.append(batch.y.cpu())
    p = torch.cat(preds).numpy().ravel()
    y = torch.cat(ys).numpy().ravel()
    return {
        "rmse": float(np.sqrt(np.mean((p - y) ** 2))),
        "mae": float(np.mean(np.abs(p - y))),
        "r2": float(r2_score(y, p)),
    }


def run(kind, graphs, seed, epochs, lr=1e-3, batch_size=64):
    torch.manual_seed(seed)
    train, val, test = split_esol(graphs, seed)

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

    best_val, best_state = float("inf"), None
    for _ in range(epochs):
        model.train()
        for batch in train_loader:
            batch = batch.to(DEVICE)
            opt.zero_grad()
            loss = F.mse_loss(model(batch), (batch.y - mean) / std)
            loss.backward()
            opt.step()
        val_rmse = evaluate(model, val_loader, mean, std)["rmse"]
        sched.step(val_rmse)
        if val_rmse < best_val:
            best_val = val_rmse
            best_state = {k: v.clone() for k, v in model.state_dict().items()}

    model.load_state_dict(best_state)
    return {
        "val_rmse": best_val,
        "test": evaluate(model, test_loader, mean, std),
        "ckpt": {"state": best_state, "config": config, "mean": mean, "std": std},
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--epochs", type=int, default=150)
    ap.add_argument("--seeds", type=int, default=3)
    ap.add_argument("--models", nargs="+", default=MODELS)
    args = ap.parse_args()

    graphs = load_esol()
    os.makedirs("checkpoints", exist_ok=True)
    os.makedirs("results", exist_ok=True)
    summary = {}

    for kind in args.models:
        runs = []
        for seed in range(args.seeds):
            r = run(kind, graphs, seed, args.epochs)
            runs.append(r)
            print(f"{kind} seed {seed}: val {r['val_rmse']:.3f} | test rmse {r['test']['rmse']:.3f}")

        summary[kind] = {
            m: {
                "mean": float(np.mean([r["test"][m] for r in runs])),
                "std": float(np.std([r["test"][m] for r in runs])),
            }
            for m in ("rmse", "mae", "r2")
        }
        # keep the run with the best validation score for the API
        best = min(runs, key=lambda r: r["val_rmse"])
        best["ckpt"]["metrics"] = summary[kind]
        torch.save(best["ckpt"], os.path.join("checkpoints", f"{kind}.pt"))

    with open(os.path.join("results", "esol_comparison.json"), "w") as f:
        json.dump(summary, f, indent=2)

    print("\nmodel | RMSE | MAE | R2")
    for kind, s in summary.items():
        print(
            f"{kind:5s} | {s['rmse']['mean']:.3f}±{s['rmse']['std']:.3f}"
            f" | {s['mae']['mean']:.3f}±{s['mae']['std']:.3f}"
            f" | {s['r2']['mean']:.3f}±{s['r2']['std']:.3f}"
        )


if __name__ == "__main__":
    main()