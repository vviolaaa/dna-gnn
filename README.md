# MolGNN: predicting molecular properties with graph neural networks

Coursework: molecules are represented as graphs (atoms are nodes, bonds are edges),
and a GNN predicts aqueous solubility (ESOL) and lipophilicity (Lipophilicity, logD).

![Prediction](docs/predict.png)

## Features

- Input by name (Ukrainian dictionary or PubChem) or by SMILES
- Molecule drawing and the exact graph the model sees
- Four architectures (GCN, GAT, GIN, GINE) with a consensus view
- Two properties, two split strategies (random and scaffold)
- Analytics: model comparison, learning curves, parity plot, error analysis
- Atom-level explanations (occlusion)
- Prediction history in SQLite

![Analytics](docs/analytics.png)

## Stack

PyTorch, PyTorch Geometric, RDKit, FastAPI, SQLite, React (Vite).

## Run

```bash
# backend
cd backend
python -m venv .venv
.venv\Scripts\activate          # Windows
pip install -r requirements.txt
python -m ml.train --datasets esol lipo --splits random scaffold
uvicorn app.main:app --reload

# frontend (second terminal)
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. Training the full set takes about 2-3 hours on CPU;
`--epochs 5 --seeds 1` gives a quick smoke test.

## Tests

```bash
cd backend
python -m pytest -q
```

## Results (test RMSE, mean over 3 splits)

Fill this table from `backend/results/*_comparison.json`.

## Limitations

- ESOL has about 1100 small organic molecules, so predictions for large drugs are extrapolation.
- Three splits per experiment: differences between architectures are within the spread.
- Occlusion explanations are unreliable for molecules with fewer than ~6 atoms.
- Only molecules are covered, not crystal structures.