import torch
from rdkit import Chem
from torch_geometric.data import Data

ATOMS = [6, 7, 8, 9, 15, 16, 17, 35, 53]  # C N O F P S Cl Br I
HYBRIDS = [
    Chem.HybridizationType.SP,
    Chem.HybridizationType.SP2,
    Chem.HybridizationType.SP3,
    Chem.HybridizationType.SP3D,
    Chem.HybridizationType.SP3D2,
]
BONDS = [
    Chem.BondType.SINGLE,
    Chem.BondType.DOUBLE,
    Chem.BondType.TRIPLE,
    Chem.BondType.AROMATIC,
]


def one_hot(value, choices):
    # last slot is "other"
    vec = [0] * (len(choices) + 1)
    vec[choices.index(value) if value in choices else -1] = 1
    return vec


def atom_features(atom):
    return (
        one_hot(atom.GetAtomicNum(), ATOMS)
        + one_hot(atom.GetDegree(), [0, 1, 2, 3, 4, 5])
        + one_hot(atom.GetFormalCharge(), [-1, 0, 1])
        + one_hot(atom.GetTotalNumHs(), [0, 1, 2, 3, 4])
        + one_hot(atom.GetHybridization(), HYBRIDS)
        + [int(atom.GetIsAromatic()), int(atom.IsInRing())]
    )


def bond_features(bond):
    return one_hot(bond.GetBondType(), BONDS) + [
        int(bond.GetIsConjugated()),
        int(bond.IsInRing()),
    ]


def smiles_to_graph(smiles, y=None):
    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        raise ValueError(f"Invalid SMILES: {smiles}")

    x = torch.tensor([atom_features(a) for a in mol.GetAtoms()], dtype=torch.float)

    src, dst, attrs = [], [], []
    for b in mol.GetBonds():
        i, j = b.GetBeginAtomIdx(), b.GetEndAtomIdx()
        f = bond_features(b)
        # undirected graph: store both directions
        src += [i, j]
        dst += [j, i]
        attrs += [f, f]

    if src:
        edge_index = torch.tensor([src, dst], dtype=torch.long)
        edge_attr = torch.tensor(attrs, dtype=torch.float)
    else:
        # single-atom molecules have no bonds
        edge_index = torch.empty((2, 0), dtype=torch.long)
        edge_attr = torch.empty((0, 7), dtype=torch.float)

    data = Data(x=x, edge_index=edge_index, edge_attr=edge_attr, smiles=smiles)
    if y is not None:
        data.y = torch.tensor([[y]], dtype=torch.float)
    return data