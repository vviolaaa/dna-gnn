import { useState } from "react";
import { COLORS } from "./charts";
import { PROPS, zoneOf } from "./props";

function agreement(spread) {
  if (spread < 0.2) return "висока узгодженість";
  if (spread < 0.5) return "середня узгодженість";
  return "низька: прогноз ненадійний";
}

export default function ResultCard({ ds, result, rmse, showSmiles }) {
  const cfg = PROPS[ds];
  const p = result.properties[ds];
  const [copied, setCopied] = useState(false);

  const span = cfg.max - cfg.min;
  const pct = (v) => Math.min(100, Math.max(0, ((v - cfg.min) / span) * 100));
  const bounds = [cfg.min, ...cfg.zones.map((z) => z.to)];

  const vals = Object.values(p.all_models);
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const spread = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length);

  const tiles = [
    ds === "esol"
      ? [(10 ** p.value * result.mol_weight).toPrecision(3), "розчинність, г/л"]
      : [result.crippen_logp.toFixed(2), "logP за Crippen (RDKit, без ML)"],
    [result.mol_weight.toFixed(1), "молекулярна маса, г/моль"],
    [result.atoms.length, "атомів (вузлів графа)"],
    [result.bonds.length, "зв'язків (ребер графа)"],
  ];

  function copy() {
    navigator.clipboard?.writeText(result.smiles);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  }

  return (
    <div className="card wide">
      <div className="result-top">
        <div>
          <h3>{cfg.title} · {result.model.toUpperCase()}</h3>
          <div className="big">{p.value.toFixed(2)}</div>
          <div className="muted">{cfg.symbol}, {cfg.unit}</div>
        </div>
        <span className="badge">{zoneOf(cfg, p.value).badge}</span>
      </div>

      <div className="gauge">
        <div className="gauge-track">
          {Object.entries(p.all_models).map(([k, v]) => (
            <div
              key={k}
              className={`dot ${k === result.model ? "main" : ""}`}
              style={{ left: `${pct(v)}%`, "--c": COLORS[k] }}
            >
              <span className="tip">{k.toUpperCase()}: {v.toFixed(2)}</span>
            </div>
          ))}
          {p.measured != null && (
            <div className="dot measured" style={{ left: `${pct(p.measured)}%` }}>
              <span className="tip">Виміряно: {p.measured.toFixed(2)}</span>
            </div>
          )}
        </div>
        <div className="zones">
          {cfg.zones.map((z, i) => (
            <span key={z.short} style={{ width: `${((z.to - bounds[i]) / span) * 100}%` }}>
              {z.short}
              <small>
                {i === 0 ? `< ${z.to}` : i === cfg.zones.length - 1 ? `> ${bounds[i]}` : `${bounds[i]} … ${z.to}`}
              </small>
            </span>
          ))}
        </div>
      </div>

      <div className="mlegend">
        {Object.entries(p.all_models).map(([k, v]) => (
          <span key={k} className={`mchip ${k === result.model ? "main" : ""}`} style={{ "--c": COLORS[k] }}>
            <i />{k.toUpperCase()} <b>{v.toFixed(2)}</b>
          </span>
        ))}
        {p.measured != null && (
          <span className="mchip"><i style={{ background: "#fff" }} />{cfg.dataset} <b>{p.measured.toFixed(2)}</b></span>
        )}
      </div>

      <div className="tiles">
        {tiles.map(([v, l]) => (
          <div key={l} className="tile"><b>{v}</b><span>{l}</span></div>
        ))}
        <div className="tile span2">
          <b>{mean.toFixed(2)} ± {spread.toFixed(2)}</b>
          <span>консенсус {vals.length} моделей: {agreement(spread)}</span>
        </div>
        <div className="tile span2">
          {p.measured != null ? (
            <>
              <b>{Math.abs(p.value - p.measured).toFixed(2)}</b>
              <span>відхилення від виміряного в {cfg.dataset} (молекула є в датасеті, тож це не чесний тест)</span>
            </>
          ) : (
            <>
              <b>± {rmse ? rmse.mean.toFixed(2) : "?"}</b>
              <span>типова похибка моделі на тесті, {cfg.symbol}</span>
            </>
          )}
        </div>
      </div>

      {showSmiles && (
        <div className="smiles">
          <span className="muted">SMILES</span>
          <code>{result.smiles}</code>
          <button onClick={copy}>{copied ? "Скопійовано" : "Копіювати"}</button>
        </div>
      )}
    </div>
  );
}