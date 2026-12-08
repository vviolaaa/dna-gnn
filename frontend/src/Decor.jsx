const STAR =
  "M50 0 C54 34 66 46 100 50 C66 54 54 66 50 100 C46 66 34 54 0 50 C34 46 46 34 50 0 Z";

const STARS = [
    { top: "58%", left: "7%", size: 60, delay: 3, glow: "#ffd166" },
  { top: "12%", right: "5%", size: 70, delay: 1.5, glow: "#6ff3ff" },
  { top: "58%", left: "-1%", size: 60, delay: 3, glow: "#ffd166" },
  { bottom: "6%", right: "4%", size: 130, delay: 2, glow: "#a78bfa" },
  { bottom: "30%", right: "22%", size: 38, delay: 4, glow: "#ffffff" },
];

export default function Decor() {
  return (
    <div className="decor" aria-hidden="true">
      <svg width="0" height="0" style={{ position: "absolute" }}>
        <defs>
          {/* alternating light/dark bands give the chrome look */}
          <linearGradient id="chrome" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.22" stopColor="#9aa0b4" />
            <stop offset="0.42" stopColor="#262836" />
            <stop offset="0.58" stopColor="#eef0fa" />
            <stop offset="0.78" stopColor="#7c8196" />
            <stop offset="1" stopColor="#ffffff" />
          </linearGradient>
        </defs>
      </svg>
      {STARS.map((s, i) => (
        <svg
          key={i}
          viewBox="0 0 100 100"
          className="star"
          style={{
            top: s.top,
            left: s.left,
            right: s.right,
            bottom: s.bottom,
            width: s.size,
            height: s.size,
            animationDelay: `${s.delay}s`,
            "--glow": s.glow,
          }}
        >
          <path d={STAR} fill="url(#chrome)" stroke="rgba(255,255,255,0.7)" strokeWidth="0.6" />
        </svg>
      ))}
    </div>
  );
}