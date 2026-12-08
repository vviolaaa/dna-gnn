import { useState } from "react";

// 24x24 stroke icons
const ICONS = {
    predict: <path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 18l-5-9V3M7.5 14h9" />,
    library: <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" />,
    history: <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2" />,
    analytics: <path d="M5 20v-9M12 20V4M19 20v-6" />,
    chevron: <path d="M9 6l6 6-6 6" />,
};

function Icon({ name }) {
    return (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor"
            strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            {ICONS[name]}
        </svg>
    );
}

const ITEMS = [
    ["predict", "Прогноз"],
    ["library", "Бібліотека"],
    ["history", "Історія"],
    ["analytics", "Аналітика"],
];

export default function Sidebar({ tab, onTab, online }) {
    const [open, setOpen] = useState(true);

    return (
        <aside className={`sidebar ${open ? "open" : ""}`}>
            <nav className="sb-nav">
                {ITEMS.map(([id, label]) => (
                    <button
                        key={id}
                        title={label}
                        className={`sb-item ${tab === id ? "active" : ""}`}
                        onClick={() => onTab(id)}
                    >
                        <Icon name={id} />
                        <span className="sb-label">{label}</span>
                    </button>
                ))}
            </nav>

            <div className="sb-spacer" />

            <i className={`sb-dot sb-hide-m ${online ? "on" : "off"}`}
                title={online ? "Бекенд підключено" : "Бекенд недоступний"} />
            <button className="sb-item sb-toggle sb-hide-m" onClick={() => setOpen(!open)}
                title={open ? "Згорнути" : "Розгорнути"}>
                <span className="chev"><Icon name="chevron" /></span>
            </button>
        </aside>
    );
}