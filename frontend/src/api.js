const API = "http://127.0.0.1:8000";

async function request(path, options) {
    const res = await fetch(`${API}${path}`, options);
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(typeof err.detail === "string" ? err.detail : "Помилка запиту");
    }
    return res.json();
}

export const getModels = () => request("/models");
export const getAnalyticsSummary = () => request("/analytics/summary");
export const getAnalyticsDetails = (dataset, split) =>
    request(`/analytics/details?dataset=${dataset}&split=${split}`);
export const getNames = () => request("/names");
export const resolveName = (query) => request(`/resolve?query=${encodeURIComponent(query)}`);
export const getLibrary = () => request("/library");
export const getRandom = () => request("/random");
export const getHistory = () => request("/history");
export const deleteHistory = (id) => request(`/history/${id}`, { method: "DELETE" });
export const clearHistory = () => request("/history", { method: "DELETE" });

export const predict = (smiles, model) =>
    request("/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ smiles, model }),
    });

export const explain = (smiles, model, dataset) =>
  request("/explain", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ smiles, model, dataset }),
  });