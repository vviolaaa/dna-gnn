import torch.nn as nn
import torch.nn.functional as F
from torch_geometric.nn import GATConv, GCNConv, GINConv, GINEConv, global_mean_pool


def mlp(i, o):
    return nn.Sequential(nn.Linear(i, o), nn.ReLU(), nn.Linear(o, o))


class GNN(nn.Module):
    # kind: gcn | gat | gin | gine (gine uses bond features)
    def __init__(self, kind, in_dim, edge_dim, hidden=128, layers=3, dropout=0.1):
        super().__init__()
        self.kind, self.dropout = kind, dropout
        self.convs, self.norms = nn.ModuleList(), nn.ModuleList()
        for i in range(layers):
            d = in_dim if i == 0 else hidden
            if kind == "gcn":
                conv = GCNConv(d, hidden)
            elif kind == "gat":
                conv = GATConv(d, hidden // 4, heads=4)
            elif kind == "gin":
                conv = GINConv(mlp(d, hidden))
            elif kind == "gine":
                conv = GINEConv(mlp(d, hidden), edge_dim=edge_dim)
            else:
                raise ValueError(f"Unknown model: {kind}")
            self.convs.append(conv)
            self.norms.append(nn.BatchNorm1d(hidden))
        self.head = nn.Sequential(nn.Linear(hidden, hidden), nn.ReLU(), nn.Linear(hidden, 1))

    def forward(self, data):
        x = data.x
        for conv, norm in zip(self.convs, self.norms):
            if self.kind == "gine":
                x = conv(x, data.edge_index, data.edge_attr)
            else:
                x = conv(x, data.edge_index)
            x = F.dropout(F.relu(norm(x)), self.dropout, self.training)
        return self.head(global_mean_pool(x, data.batch))