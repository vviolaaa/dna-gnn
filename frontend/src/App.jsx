import { useEffect, useState } from "react";
import { getModels, getNames, getRandom, predict, resolveName } from "./api";
import Sidebar from "./Sidebar";
import Analytics from "./Analytics";
import Decor from "./Decor";
import GraphView from "./GraphView";
import Library from "./Library";
import { PROPS } from "./props";
import ResultCard from "./ResultCard";
import History from "./History";
import Explain from "./Explain";
import "./App.css";

const EXAMPLES = ["Етанол", "Бензол", "Нафталін", "Аспірин", "Кофеїн"];

export default function App() {
  const [tab, setTab] = useState("predict");
  const [mode, setMode] = useState("name"); // name | smiles
  const [query, setQuery] = useState("Етанол");
  const [names, setNames] = useState([]);
  const [datasets, setDatasets] = useState({});
  const [model, setModel] = useState("gine");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    getModels()
      .then((d) => {
        setDatasets(d.datasets);
        setModel(d.default);
      })
      .catch(() => setError("Бекенд недоступний"));
    getNames().then(setNames).catch(() => { });
  }, []);

  const modelNames = Object.keys(Object.values(datasets)[0]?.models || {});

  async function run(value = query, m = mode) {
    setLoading(true);
    setError("");
    try {
      // in name mode: name -> SMILES first, then predict
      const smiles = m === "name" ? (await resolveName(value)).smiles : value.trim();
      setResult(await predict(smiles, model));
    } catch (e) {
      setError(e.message);
      setResult(null);
    } finally {
      setLoading(false);
    }
  }

  // open a known molecule on the prediction tab
  function open(smiles, label) {
    setTab("predict");
    setMode(label ? "name" : "smiles");
    setQuery(label || smiles);
    run(smiles, "smiles");
  }

  async function random() {
    try {
      open((await getRandom()).smiles);
    } catch (e) {
      setError(e.message);
    }
  }

  const shown = result ? Object.keys(PROPS).filter((ds) => result.properties[ds]) : [];

  return (
    <div className="shell">
      <Decor />
      <Sidebar tab={tab} onTab={setTab} online={modelNames.length > 0} />
      <main className="app">
        <h1>Прогноз властивостей молекул</h1>
        <p className="sub">Графові нейронні мережі, навчені на ESOL (розчинність) та Lipophilicity (ліпофільність)</p>
        {tab === "analytics" && <Analytics onPick={(s) => open(s)} />}
        {tab === "library" && <Library onPick={open} />}
        {tab === "history" && <History onPick={(s) => open(s)} />}

        {tab === "predict" && (
          <>
            <div className="examples">
              <button className={`chip ${mode === "name" ? "active" : ""}`} onClick={() => setMode("name")}>
                За назвою
              </button>
              <button className={`chip ${mode === "smiles" ? "active" : ""}`} onClick={() => setMode("smiles")}>
                SMILES
              </button>
            </div>

            <div className="controls">
              <input
                list={mode === "name" ? "names" : undefined}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && run()}
                placeholder={
                  mode === "name"
                    ? "Назва: етанол, аспірин, ibuprofen..."
                    : "Введіть SMILES, наприклад CCO"
                }
              />
              <datalist id="names">
                {names.map((n) => <option key={n} value={n} />)}
              </datalist>
              <select value={model} onChange={(e) => setModel(e.target.value)}>
                {modelNames.map((m) => (
                  <option key={m} value={m}>{m.toUpperCase()}</option>
                ))}
              </select>
              <button onClick={() => run()} disabled={loading || !query.trim()}>
                {loading ? "..." : "Прогнозувати"}
              </button>
            </div>

            <div className="examples">
              {EXAMPLES.map((name) => (
                <button
                  key={name}
                  className="chip"
                  onClick={() => {
                    setMode("name");
                    setQuery(name);
                    run(name, "name");
                  }}
                >
                  {name}
                </button>
              ))}
              <button className="chip accent" onClick={random}>✦ Випадкова з ESOL</button>
              <button className="chip accent" onClick={() => setTab("library")}>Усі молекули →</button>
            </div>

            {error && <div className="error">{error}</div>}

            {result && (
              <div className="grid">
                <div className="card">
                  <h3>Структура</h3>
                  {result.name && <div className="mol-name">{result.name}</div>}
                  <div dangerouslySetInnerHTML={{ __html: result.svg }} />
                  <p className="muted small">Хімічне креслення для людини (RDKit).</p>
                </div>
                <div className="card">
                  <h3>Граф (атоми та зв'язки)</h3>
                  <GraphView atoms={result.atoms} bonds={result.bonds} />
                  <p className="muted small">
                    Те, що бачить нейромережа: вузли це атоми, ребра це зв'язки. Наведіть на атом.
                  </p>
                </div>
                {shown.map((ds, i) => (
                  <ResultCard
                    key={ds}
                    ds={ds}
                    result={result}
                    rmse={datasets[ds]?.models[model]?.rmse}
                    showSmiles={i === 0}
                  />
                ))}

                              {shown.length > 0 && <Explain result={result} datasets={shown} />}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}