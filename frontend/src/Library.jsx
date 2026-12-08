import { useEffect, useMemo, useState } from "react";
import { getLibrary } from "./api";

export default function Library({ onPick }) {
  const [lib, setLib] = useState([]);
  const [error, setError] = useState("");
  const [cat, setCat] = useState("Усі");
  const [q, setQ] = useState("");

  useEffect(() => {
    getLibrary().then(setLib).catch((e) => setError(e.message));
  }, []);

  const items = useMemo(() => {
    const s = q.trim().toLowerCase();
    return lib
      .filter((c) => cat === "Усі" || c.category === cat)
      .flatMap((c) => c.items.map((it) => ({ ...it, category: c.category })))
      .filter((it) => !s || it.name.toLowerCase().includes(s));
  }, [lib, cat, q]);

  if (error) return <div className="error">{error}</div>;

  return (
    <div>
      <input
        className="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Пошук у бібліотеці..."
      />
      <div className="examples">
        {["Усі", ...lib.map((c) => c.category)].map((c) => (
          <button key={c} className={`chip ${cat === c ? "active" : ""}`} onClick={() => setCat(c)}>
            {c}
          </button>
        ))}
      </div>
      <p className="muted small">
        {items.length} молекул. Натисніть на картку, щоб отримати прогноз. Інших немає в списку?
        Введіть англійську назву на вкладці «Прогноз», вона шукається в PubChem.
      </p>
      <div className="mol-grid">
        {items.map((it) => (
          <button key={it.smiles} className="mol-card" onClick={() => onPick(it.smiles, it.name)}>
            <div dangerouslySetInnerHTML={{ __html: it.svg }} />
            <b>{it.name}</b>
            <small>{it.category}</small>
          </button>
        ))}
      </div>
    </div>
  );
}