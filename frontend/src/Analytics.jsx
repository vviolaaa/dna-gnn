import { useEffect, useState } from "react";
import { getAnalyticsDetails, getAnalyticsSummary } from "./api";
import { COLORS, Curves, ErrorHist, ForestPlot, Parity } from "./charts";
import { PROPS } from "./props";

const SPLITS = { random: "Випадковий розподіл", scaffold: "За каркасами (scaffold)" };

const within = (preds, t) =>
  (preds.filter((p) => Math.abs(p.pred - p.y) <= t).length / preds.length) * 100;

function Kpi({ value, label }) {
  return <div className="tile"><b>{value}</b><span>{label}</span></div>;
}

function Seg({ options, value, onChange }) {
  return (
    <div className="seg">
      {options.map(([v, label]) => (
        <button key={v} className={value === v ? "active" : ""} onClick={() => onChange(v)}>{label}</button>
      ))}
    </div>
  );
}

function Body({ all, onPick }) {
  const [ds, setDs] = useState(Object.keys(all)[0]);
  const [split, setSplit] = useState("random");
  const [sel, setSel] = useState(null);
  const [metric, setMetric] = useState("rmse");
  const [curve, setCurve] = useState("val_rmse");
  const [det, setDet] = useState(null);
  const [error, setError] = useState("");

  const splits = Object.keys(all[ds]);
  const sp = splits.includes(split) ? split : splits[0];
  const key = `${ds}/${sp}`;

  useEffect(() => {
    getAnalyticsDetails(ds, sp)
      .then((data) => setDet({ key: `${ds}/${sp}`, data }))
      .catch((e) => setError(e.message));
  }, [ds, sp]);

  if (error) return <div className="error">{error}</div>;

  const cfg = PROPS[ds];
  const summary = all[ds][sp];
  const names = Object.keys(summary);
  const pick = (cmp) => names.reduce((a, b) => (cmp(summary[a].rmse.mean, summary[b].rmse.mean) ? a : b));
  const best = pick((a, b) => a <= b);
  const worstName = pick((a, b) => a >= b);
  const gap = summary[worstName].rmse.mean - summary[best].rmse.mean;
  const noise = summary[best].rmse.std;
  const cur = sel && summary[sel] ? sel : best;

  const both = all[ds].random && all[ds].scaffold;
  const rel = both
    ? names.map((k) => all[ds].scaffold[k].rmse.mean / all[ds].random[k].rmse.mean - 1)
    : [];
  const avgRise = rel.length ? (rel.reduce((a, b) => a + b, 0) / rel.length) * 100 : 0;

  const details = det && det.key === key ? det.data : null;
  const preds = details ? details[cur].preds : [];
  const worst = [...preds]
    .sort((a, b) => Math.abs(b.pred - b.y) - Math.abs(a.pred - a.y))
    .slice(0, 8);

  return (
    <div>
      <div className="controls-row">
        <Seg options={Object.keys(all).map((k) => [k, PROPS[k]?.label ?? k])} value={ds} onChange={setDs} />
        <Seg options={splits.map((s) => [s, SPLITS[s]])} value={sp} onChange={setSplit} />
      </div>

      <div className="sec"><i>1</i>Огляд</div>
      <div className="tiles">
        <Kpi value={best.toUpperCase()} label="найкраща архітектура за RMSE" />
        <Kpi value={summary[best].rmse.mean.toFixed(2)} label={`RMSE, ${cfg.symbol}`} />
        <Kpi value={summary[best].r2.mean.toFixed(2)} label="R² на тесті" />
        <Kpi value={details ? `${within(details[best].preds, 1).toFixed(0)}%` : "…"} label={`молекул з похибкою до ±1 ${cfg.symbol}`} />
      </div>
      <div className="verdict">
        {gap < noise
          ? `Різниця між найкращою та найгіршою архітектурою (${gap.toFixed(3)}) менша за розкид між розбиттями (σ ≈ ${noise.toFixed(3)}). Статистично значущої переваги жодної з архітектур немає.`
          : `${best.toUpperCase()} випереджає ${worstName.toUpperCase()} на ${gap.toFixed(3)} RMSE, що більше за розкид між розбиттями (σ ≈ ${noise.toFixed(3)}).`}
      </div>

      <div className="sec"><i>2</i>Порівняння архітектур</div>
      <div className="card wide">
        <Seg options={[["rmse", "RMSE"], ["mae", "MAE"], ["r2", "R²"]]} value={metric} onChange={setMetric} />
        <ForestPlot summary={summary} metric={metric} />
        <p className="muted small">
          Точка це середнє за кількома розбиттями, вуса це стандартне відхилення. Світла смуга показує
          діапазон найкращої моделі: якщо вуса інших моделей її перетинають, різниця може бути випадковою.
        </p>
      </div>

      {!details ? (
        <p className="muted">Завантаження...</p>
      ) : (
        <>
          <div className="sec"><i>3</i>Процес навчання</div>
          <div className="card wide">
            <Seg
              options={[["val_rmse", "RMSE на validation"], ["train_loss", "Втрати на train"]]}
              value={curve}
              onChange={setCurve}
            />
            <Curves
              key={curve + key}
              details={details}
              field={curve}
              yLabel={curve === "val_rmse" ? "RMSE" : "MSE (нормований)"}
            />
            <p className="muted small">Наведіть курсор на графік, щоб побачити значення. Клік по моделі в легенді ховає її лінію.</p>
          </div>

          <div className="sec"><i>4</i>Деталі моделі</div>
          <div className="card wide">
            <Seg options={names.map((k) => [k, k.toUpperCase()])} value={cur} onChange={setSel} />
            <div className="tiles">
              <Kpi value={`${within(preds, 0.5).toFixed(0)}%`} label={`у межах ±0.5 ${cfg.symbol}`} />
              <Kpi value={`${within(preds, 1).toFixed(0)}%`} label={`у межах ±1 ${cfg.symbol}`} />
              <Kpi value={preds.length} label="молекул у тестовій вибірці" />
              <Kpi value={Math.max(...preds.map((p) => Math.abs(p.pred - p.y))).toFixed(2)} label="найбільша похибка" />
            </div>
          </div>

          <div className="grid">
            <div className="card">
              <h3>Прогноз проти виміряного</h3>
              <Parity preds={preds} color={COLORS[cur]} unit={cfg.symbol} />
              <p className="muted small">Пунктир це ідеал, світла смуга це ±1. Рожеві точки виходять за смугу.</p>
            </div>
            <div className="card">
              <h3>Розподіл похибок</h3>
              <ErrorHist preds={preds} color={COLORS[cur]} />
              <p className="muted small">Центр біля нуля означає відсутність систематичного зсуву.</p>
            </div>

            <div className="card wide">
              <h3>Найбільші помилки ({cur.toUpperCase()}): натисніть на рядок, щоб відкрити молекулу</h3>
              <table className="worst">
                <thead>
                  <tr><th>SMILES</th><th>Виміряно</th><th>Прогноз</th><th>Похибка</th><th></th></tr>
                </thead>
                <tbody>
                  {worst.map((w, i) => (
                    <tr key={i} onClick={() => onPick(w.smiles)}>
                      <td title={w.smiles}>{w.smiles}</td>
                      <td>{w.y.toFixed(2)}</td>
                      <td>{w.pred.toFixed(2)}</td>
                      <td>{(w.pred - w.y).toFixed(2)}</td>
                      <td>{w.pred > w.y ? "завищено" : "занижено"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {both && (
        <>
          <div className="sec"><i>5</i>Узагальнення на нові молекули</div>
          <div className="card wide">
            <table className="worst">
              <thead>
                <tr><th>Модель</th><th>RMSE random</th><th>RMSE scaffold</th><th>Зміна</th></tr>
              </thead>
              <tbody>
                {names.map((k, i) => (
                  <tr key={k} style={{ cursor: "default" }}>
                    <td>{k.toUpperCase()}</td>
                    <td>{all[ds].random[k].rmse.mean.toFixed(3)}</td>
                    <td>{all[ds].scaffold[k].rmse.mean.toFixed(3)}</td>
                    <td>{rel[i] >= 0 ? "+" : ""}{(rel[i] * 100).toFixed(0)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="verdict">
              На молекулах з незнайомими каркасами похибка {avgRise >= 0 ? "зростає" : "змінюється"} в середньому на {Math.abs(avgRise).toFixed(0)}%.
              Саме scaffold-розбиття показує, наскільки модель справді вчиться хімії, а не запам'ятовує схожі молекули.
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default function Analytics({ onPick }) {
  const [all, setAll] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    getAnalyticsSummary().then(setAll).catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="error">{error}</div>;
  if (!all) return <p className="muted">Завантаження...</p>;
  return <Body all={all} onPick={onPick} />;
}