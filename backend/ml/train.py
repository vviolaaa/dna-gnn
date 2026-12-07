import os

import numpy as np
import torch
import torch.nn.functional as F
from sklearn.metrics import r2_score
from torch_geometric.loader import DataLoader

from ml.dataset import load_esol, split_esol
from ml.models import GCN

DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")


@torch.no_grad()
def evaluate(model, loader, mean, std):
    model.eval()
    preds, ys = [], []
    for batch in loader:
        batch = batch.to(DEVICE)
        preds.append(model(batch).cpu() * std + mean)  # back to original units
        ys.append(batch.y.cpu())
    p = torch.cat(preds).numpy().ravel()
    y = torch.cat(ys).numpy().ravel()
    return {
        "rmse": float(np.sqrt(np.mean((p - y) ** 2))),
        "mae": float(np.mean(np.abs(p - y))),
        "r2": float(r2_score(y, p)),
    }


def main(epochs=200, lr=1e-3, batch_size=64, seed=42):
    torch.manual_seed(seed)
    graphs = load_esol()
    train, val, test = split_esol(graphs, seed)

    # normalize targets with train statistics only
    y_train = torch.cat([d.y for d in train])
    mean, std = y_train.mean().item(), y_train.std().item()

    train_loader = DataLoader(train, batch_size=batch_size, shuffle=True)
    val_loader = DataLoader(val, batch_size=batch_size)
    test_loader = DataLoader(test, batch_size=batch_size)

    config = {"in_dim": graphs[0].x.shape[1], "hidden": 128, "layers": 3, "dropout": 0.1}
    model = GCN(**config).to(DEVICE)
    opt = torch.optim.Adam(model.parameters(), lr=lr, weight_decay=1e-5)

    best_val, best_state = float("inf"), None
    for epoch in range(1, epochs + 1):
        model.train()
        total = 0.0
        for batch in train_loader:
            batch = batch.to(DEVICE)
            opt.zero_grad()
            loss = F.mse_loss(model(batch), (batch.y - mean) / std)
            loss.backward()
            opt.step()
            total += loss.item() * batch.num_graphs
        val_m = evaluate(model, val_loader, mean, std)
        if val_m["rmse"] < best_val:
            best_val = val_m["rmse"]
            best_state = {k: v.clone() for k, v in model.state_dict().items()}
        if epoch % 10 == 0:
            print(f"epoch {epoch:3d} | train mse {total / len(train):.4f} | val rmse {val_m['rmse']:.3f}")

    model.load_state_dict(best_state)
    test_m = evaluate(model, test_loader, mean, std)
    print(f"TEST  rmse {test_m['rmse']:.3f} | mae {test_m['mae']:.3f} | r2 {test_m['r2']:.3f}")

    os.makedirs("checkpoints", exist_ok=True)
    torch.save(
        {"state": best_state, "config": config, "mean": mean, "std": std, "metrics": test_m},
        os.path.join("checkpoints", "gcn.pt"),
    )


if __name__ == "__main__":
    main()