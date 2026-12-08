import { useEffect, useState } from "react";
import { clearHistory, deleteHistory, getHistory } from "./api";

// SQLite stores UTC time without a zone marker
const fmt = (s) => new Date(s.replace(" ", "T") + "Z").toLocaleString("uk-UA");

export default function History({ onPick }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);

  const load = () => getHistory().then(setRows).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  async function remove(e, id) {
    e.stopPropagation(); // do not open the row
    await deleteHistory(id);
    load();
  }

  async function clearAll() {
    if (!confirm) {
      setConfirm(true);
      setTimeout(() => setConfirm(false), 3000);
      return;
    }
    await clearHistory();
    setConfirm(false);
    load();
  }

  if (error) return <div className="error">{error}</div>;
  if (!rows) return <p className="muted">Завантаження...</p>;
  if (!rows.length) return <p className="muted">Історія порожня: зробіть перший прогноз.</p>;

  return (
    <div className="card wide" style={{ marginTop: 24 }}>
      <div className="result-top">
        <h3>Останні прогнози ({rows.length}): натисніть на рядок, щоб відкрити</h3>
        <button className="chip" onClick={clearAll}>
          {confirm ? "Натисніть ще раз для підтвердження" : "Очистити все"}
        </button>
      </div>
      <table className="worst hist">
        <thead>
          <tr>
            <th>Молекула</th><th>Модель</th><th>log S</th><th>log D</th><th>Час</th><th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} onClick={() => onPick(r.smiles)}>
              <td title={r.smiles}>{r.name || r.smiles}</td>
              <td>{r.model.toUpperCase()}</td>
              <td>{r.esol != null ? r.esol.toFixed(2) : "–"}</td>
              <td>{r.lipo != null ? r.lipo.toFixed(2) : "–"}</td>
              <td>{fmt(r.created_at)}</td>
              <td><button className="del" onClick={(e) => remove(e, r.id)}>✕</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}