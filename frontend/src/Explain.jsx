import { useEffect, useState } from "react";
import { explain } from "./api";
import { PROPS } from "./props";

export default function Explain({ result, datasets }) {
  const [ds, setDs] = useState(datasets[0]);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  const active = datasets.includes(ds) ? ds : datasets[0];

  useEffect(() => {
    let stale = false;
    setData(null);
    setError("");
    explain(result.smiles, result.model, active)
      .then((d) => !stale && setData(d))
      .catch((e) => !stale && setError(e.message));
    return () => { stale = true; };
  }, [result.smiles, result.model, active]);

  const cfg = PROPS[active];
  const top = data
    ? data.contributions
        .map((v, i) => ({ v, i, sym: result.atoms[i].symbol }))
        .sort((a, b) => Math.abs(b.v) - Math.abs(a.v))
        .slice(0, 6)
    : [];
  const peak = top.length ? Math.abs(top[0].v) || 1 : 1;

  return (
    <div className="card wide">
      <div className="result-top">
        <h3>Які атоми впливають на прогноз · {result.model.toUpperCase()}</h3>
        <div className="examples" style={{ margin: 0 }}>
          {datasets.map((d) => (
            <button key={d} className={`chip ${active === d ? "active" : ""}`} onClick={() => setDs(d)}>
              {PROPS[d].symbol}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="error">{error}</div>}
      {!data && !error && <p className="muted">Обчислення...</p>}

            {data && (
        <>
          {result.atoms.length < 6 && (
            <p className="muted small">
              Для дуже малих молекул пояснення ненадійне: видалення атома дає структуру, якої модель не бачила.
            </p>
          )}

          <div className="explain">
            <div dangerouslySetInnerHTML={{ __html: data.svg }} />
            <div>
              <div className="exp-legend">
                <span><i style={{ background: "#6ff3ff" }} />підвищує {cfg.symbol}</span>
                <span><i style={{ background: "#ff7ad9" }} />знижує {cfg.symbol}</span>
              </div>
              {top.map((t) => (
                <div key={t.i} className="exp-row">
                  <span className="exp-atom">{t.sym}{t.i}</span>
                  <div className="exp-track">
                    <div
                      className="exp-bar"
                      style={{
                        width: `${(Math.abs(t.v) / peak) * 100}%`,
                        background: t.v >= 0 ? "#6ff3ff" : "#ff7ad9",
                      }}
                    />
                  </div>
                  <b>{t.v >= 0 ? "+" : ""}{t.v.toFixed(2)}</b>
                </div>
              ))}
              <p className="muted small">
                Внесок атома це зміна прогнозу, якщо цей атом прибрати з графа. Це поведінка моделі,
                а не доведений хімічний механізм.
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}