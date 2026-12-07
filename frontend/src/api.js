const API = "http://127.0.0.1:8000";

export async function getModels() {
  const res = await fetch(`${API}/models`);
  if (!res.ok) throw new Error("Cannot load models");
  return res.json();
}

export async function predict(smiles, model) {
  const res = await fetch(`${API}/predict`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ smiles, model }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Request failed");
  }
  return res.json();
}