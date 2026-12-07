import { useEffect, useState } from "react";
import { getModels, predict } from "./api";
import GraphView from "./GraphView";
import Decor from "./Decor";
import "./App.css";

const EXAMPLES = {
  Ethanol: "CCO",
  Benzene: "c1ccccc1",
  Naphthalene: "c1ccc2ccccc2c1",
  Aspirin: "CC(=O)Oc1ccccc1C(=O)O",
  Caffeine: "Cn1cnc2c1c(=O)n(C)c(=O)n2C",
};

function solubilityClass(logS) {
  if (logS > -1) return "highly soluble";
  if (logS > -3) return "soluble";
  if (logS > -5) return "slightly soluble";
  return "poorly soluble";
}

export default function App() {
  const [smiles, setSmiles] = useState("CCO");
  const [models, setModels] = useState({});
  const [model, setModel] = useState("gine");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    getModels()
      .then((d) => {
        setModels(d.models);
        setModel(d.default);
      })
      .catch(() => setError("Backend is not reachable"));
  }, []);

  async function run(s = smiles) {
    setLoading(true);
    setError("");
    try {
      setResult(await predict(s.trim(), model));
    } catch (e) {
      setError(e.message);
      setResult(null);
    } finally {
      setLoading(false);
    }
  }

  const metrics = models[model]?.rmse;

  return (
    <div className="app">

      <Decor />
      <h1>Molecule solubility predictor</h1>
      <p className="sub">Graph neural network trained on ESOL (log solubility in water)</p>

      <div className="controls">
        <input
          value={smiles}
          onChange={(e) => setSmiles(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && run()}
          placeholder="Enter SMILES, e.g. CCO"
        />
        <select value={model} onChange={(e) => setModel(e.target.value)}>
          {Object.keys(models).map((m) => (
            <option key={m} value={m}>{m.toUpperCase()}</option>
          ))}
        </select>
        <button onClick={() => run()} disabled={loading || !smiles.trim()}>
          {loading ? "..." : "Predict"}
        </button>
      </div>

      <div className="examples">
        {Object.entries(EXAMPLES).map(([name, s]) => (
          <button
            key={name}
            className="chip"
            onClick={() => {
              setSmiles(s);
              run(s);
            }}
          >
            {name}
          </button>
        ))}
      </div>

      {error && <div className="error">{error}</div>}

      {result && (
        <div className="grid">
          <div className="card">
            <h3>Structure</h3>
            <div dangerouslySetInnerHTML={{ __html: result.svg }} />
          </div>
          <div className="card">
            <h3>Graph (atoms and bonds)</h3>
            <GraphView atoms={result.atoms} bonds={result.bonds} />
          </div>
          <div className="card wide">
            <h3>Prediction</h3>
            <div className="big">{result.log_solubility.toFixed(2)}</div>
            <div className="muted">
              log S (mol/L) · {solubilityClass(result.log_solubility)}
            </div>
            <table>
              <tbody>
                <tr><td>Solubility</td><td>{result.solubility_g_per_l.toPrecision(3)} g/L</td></tr>
                <tr><td>Molecular weight</td><td>{result.mol_weight.toFixed(2)} g/mol</td></tr>
                <tr><td>Atoms / bonds</td><td>{result.atoms.length} / {result.bonds.length}</td></tr>
                <tr><td>Model</td><td>{result.model.toUpperCase()}</td></tr>
                {metrics && (
                  <tr>
                    <td>Model test RMSE</td>
                    <td>{metrics.mean.toFixed(2)} ± {metrics.std.toFixed(2)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}