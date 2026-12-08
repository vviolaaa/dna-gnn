import { useState } from "react";

const W = 480, H = 320, L = 52, R = 16, T = 16, B = 44;
export const COLORS = { gcn: "#6ff3ff", gat: "#ffd166", gin: "#a78bfa", gine: "#ff7ad9" };

const lin = (d0, d1, r0, r1) => (v) => r0 + ((v - d0) / (d1 - d0 || 1)) * (r1 - r0);
const ticks = (a, b, n = 5) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
const fmt = (v) => String(Number(v.toFixed(2)));

function Axes({ sx, sy, xt = [], yt, xLabel, yLabel }) {
  return (
    <g fontSize="11" fill="#9a98b3">
      {yt.map((v, i) => (
        <g key={`y${i}`}>
          <line x1={L} x2={W - R} y1={sy(v)} y2={sy(v)} stroke="rgba(255,255,255,0.08)" />
          <text x={L - 8} y={sy(v) + 4} textAnchor="end">{fmt(v)}</text>
        </g>
      ))}
      {xt.map((v, i) => (
        <text key={`x${i}`} x={sx(v)} y={H - B + 16} textAnchor="middle">{fmt(v)}</text>
      ))}
      <text x={(L + W - R) / 2} y={H - 6} textAnchor="middle">{xLabel}</text>
      <text transform="rotate(-90)" x={-(T + H - B) / 2} y={14} textAnchor="middle">{yLabel}</text>
    </g>
  );
}

// dot with whiskers (mean +- std): shows whether models really differ
export function ForestPlot({ summary, metric }) {
  const rows = Object.entries(summary)
    .map(([k, v]) => ({ k, ...v[metric] }))
    .sort((a, b) => (metric === "r2" ? b.mean - a.mean : a.mean - b.mean));
  const lo0 = Math.min(...rows.map((r) => r.mean - r.std));
  const hi0 = Math.max(...rows.map((r) => r.mean + r.std));
  const pad = (hi0 - lo0) * 0.2 || 0.1;
  const lo = lo0 - pad, hi = hi0 + pad;
  const rh = 56;
  const h = T + rows.length * rh + B;
  const sx = lin(lo, hi, L, W - R);
  const best = rows[0];

  return (
    <svg viewBox={`0 0 ${W} ${h}`} className="chart">
      <g fontSize="11" fill="#9a98b3">
        {ticks(lo, hi, 4).map((v, i) => (
          <g key={i}>
            <line x1={sx(v)} x2={sx(v)} y1={T} y2={h - B} stroke="rgba(255,255,255,0.08)" />
            <text x={sx(v)} y={h - B + 16} textAnchor="middle">{v.toFixed(3)}</text>
          </g>
        ))}
        <text x={(L + W - R) / 2} y={h - 6} textAnchor="middle">
          {metric.toUpperCase()} (середнє ± стд.)
        </text>
      </g>
      <rect
        x={sx(best.mean - best.std)} y={T}
        width={sx(best.mean + best.std) - sx(best.mean - best.std)} height={h - B - T}
        fill="#fff" fillOpacity="0.07"
      />
      {rows.map((r, i) => {
        const cy = T + rh * (i + 0.5);
        return (
          <g key={r.k} className="frow">
            <rect className="hit" x={0} y={cy - rh / 2} width={W} height={rh} fill="transparent" />
            <text x={8} y={cy + 4} fill="#ecebf5" fontSize="12" fontWeight="600">{r.k.toUpperCase()}</text>
            <g stroke={COLORS[r.k]} strokeWidth="2">
              <line x1={sx(r.mean - r.std)} x2={sx(r.mean + r.std)} y1={cy} y2={cy} />
              <line x1={sx(r.mean - r.std)} x2={sx(r.mean - r.std)} y1={cy - 7} y2={cy + 7} />
              <line x1={sx(r.mean + r.std)} x2={sx(r.mean + r.std)} y1={cy - 7} y2={cy + 7} />
            </g>
            <circle cx={sx(r.mean)} cy={cy} r="7" fill={COLORS[r.k]} stroke="#fff" strokeWidth="1.5" />
            <text x={sx(r.mean)} y={cy - 14} textAnchor="middle" fill="#ecebf5" fontSize="11">
              {r.mean.toFixed(3)}
            </text>
            <title>{`${r.k.toUpperCase()}: ${r.mean.toFixed(3)} ± ${r.std.toFixed(3)}`}</title>
          </g>
        );
      })}
    </svg>
  );
}

export function Curves({ details, field, yLabel }) {
  const [off, setOff] = useState({});
  const [hover, setHover] = useState(null);
  const names = Object.keys(details);
  const shown = names.filter((k) => !off[k]);
  const n = details[names[0]].history[field].length;

  // clip the noisy first epochs so the interesting part stays readable
  const sorted = names.flatMap((k) => details[k].history[field]).sort((a, b) => a - b);
  const lo = sorted[0];
  const hi = sorted[Math.floor(sorted.length * 0.97)];
  const sx = lin(0, n, L, W - R);
  const sy = lin(lo, hi, H - B, T);
  const cid = `clip-${field}`;

  function onMove(e) {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const ep = Math.round(((x - L) / (W - L - R)) * n);
    setHover(ep >= 1 && ep <= n ? ep : null);
  }

  const flip = hover && hover > n * 0.6;
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        <Axes sx={sx} sy={sy} xt={ticks(0, n)} yt={ticks(lo, hi)} xLabel="Епоха" yLabel={yLabel} />
        <clipPath id={cid}><rect x={L} y={T} width={W - L - R} height={H - T - B} /></clipPath>
        <g clipPath={`url(#${cid})`}>
          {shown.map((k) => (
            <path key={k} fill="none" stroke={COLORS[k]} strokeWidth="1.8"
              d={details[k].history[field].map((v, i) => `${i ? "L" : "M"}${sx(i + 1)},${sy(v)}`).join(" ")} />
          ))}
        </g>
        {hover && (
          <g pointerEvents="none">
            <line x1={sx(hover)} x2={sx(hover)} y1={T} y2={H - B} stroke="#fff" strokeOpacity="0.4" />
            {shown.map((k) => (
              <circle key={k} cx={sx(hover)} cy={Math.max(T, sy(details[k].history[field][hover - 1]))}
                r="4" fill={COLORS[k]} stroke="#fff" />
            ))}
            <g transform={`translate(${flip ? sx(hover) - 124 : sx(hover) + 10},${T + 6})`}>
              <rect width="114" height={22 + shown.length * 15} rx="8" fill="rgba(10,8,18,0.92)" stroke="rgba(255,255,255,0.25)" />
              <text x="10" y="16" fontSize="11" fill="#9a98b3">Епоха {hover}</text>
              {shown.map((k, i) => (
                <text key={k} x="10" y={32 + i * 15} fontSize="11" fill={COLORS[k]}>
                  {k.toUpperCase()}: {details[k].history[field][hover - 1].toFixed(3)}
                </text>
              ))}
            </g>
          </g>
        )}
      </svg>
      <div className="legend">
        {names.map((k) => (
          <button key={k} className={`lg ${off[k] ? "off" : ""}`} onClick={() => setOff({ ...off, [k]: !off[k] })}>
            <i style={{ background: COLORS[k] }} />{k.toUpperCase()}
          </button>
        ))}
      </div>
    </>
  );
}

export function Parity({ preds, color, unit = "log S" }) {
  const [h, setH] = useState(null);
  const all = preds.flatMap((p) => [p.y, p.pred]);
  const lo = Math.floor(Math.min(...all));
  const hi = lo + 2 * Math.ceil((Math.ceil(Math.max(...all)) - lo) / 2);
  const sx = lin(lo, hi, L, W - R);
  const sy = lin(lo, hi, H - B, T);
  const t = ticks(lo, hi, (hi - lo) / 2);
  // +-1 log unit band around the ideal line
  const band = [[lo, lo - 1], [hi, hi - 1], [hi, hi + 1], [lo, lo + 1]]
    .map(([a, b]) => `${sx(a)},${sy(b)}`).join(" ");
  const p = h != null ? preds[h] : null;
  const px = p ? sx(p.y) : 0, py = p ? sy(p.pred) : 0;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" onMouseLeave={() => setH(null)}>
            <Axes sx={sx} sy={sy} xt={t} yt={t} xLabel={`Виміряно (${unit})`} yLabel={`Прогноз (${unit})`} />
      <clipPath id="parity-clip"><rect x={L} y={T} width={W - L - R} height={H - T - B} /></clipPath>
      <g clipPath="url(#parity-clip)">
        <polygon points={band} fill="#fff" fillOpacity="0.06" />
        <line x1={sx(lo)} y1={sy(lo)} x2={sx(hi)} y2={sy(hi)} stroke="#fff" strokeDasharray="4 4" opacity="0.5" />
      </g>
      {preds.map((q, i) => (
        <circle key={i} className="pt" cx={sx(q.y)} cy={sy(q.pred)} r="3.5"
          fill={Math.abs(q.pred - q.y) > 1 ? "#ff7ad9" : color} fillOpacity="0.8"
          onMouseEnter={() => setH(i)} />
      ))}
      {p && (
        <g pointerEvents="none" transform={`translate(${px > W / 2 ? px - 200 : px + 10},${py < H / 2 ? py + 10 : py - 54})`}>
          <rect width="190" height="44" rx="8" fill="rgba(10,8,18,0.94)" stroke="rgba(255,255,255,0.25)" />
          <text x="10" y="18" fontSize="11" fill="#ecebf5">
            {p.smiles.length > 26 ? p.smiles.slice(0, 25) + "…" : p.smiles}
          </text>
          <text x="10" y="35" fontSize="11" fill="#9a98b3">
            виміряно {p.y.toFixed(2)} · прогноз {p.pred.toFixed(2)}
          </text>
        </g>
      )}
    </svg>
  );
}

export function ErrorHist({ preds, color }) {
  const errs = preds.map((p) => p.pred - p.y);
  const m = Math.ceil(Math.max(...errs.map(Math.abs)) * 2) / 2 || 1;
  const bins = 16;
  const bw = (2 * m) / bins;
  const counts = Array(bins).fill(0);
  errs.forEach((e) => { counts[Math.min(bins - 1, Math.floor((e + m) / bw))]++; });
  const top = Math.ceil(Math.max(...counts) / 5) * 5;
  const sx = lin(-m, m, L, W - R);
  const sy = lin(0, top, H - B, T);
  const barW = (W - L - R) / bins;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart">
      <Axes sx={sx} sy={sy} xt={ticks(-m, m, 4)} yt={ticks(0, top)}
        xLabel="Похибка (прогноз − виміряно)" yLabel="Кількість молекул" />
      {counts.map((c, i) => (
        <rect key={i} className="bar" x={L + i * barW + 1} y={sy(c)} width={barW - 2}
          height={sy(0) - sy(c)} rx="3" fill={color} fillOpacity="0.7">
          <title>{`від ${(-m + i * bw).toFixed(2)} до ${(-m + (i + 1) * bw).toFixed(2)}: ${c} мол.`}</title>
        </rect>
      ))}
      <line x1={sx(0)} x2={sx(0)} y1={T} y2={H - B} stroke="#fff" strokeDasharray="4 4" opacity="0.5" />
    </svg>
  );
}