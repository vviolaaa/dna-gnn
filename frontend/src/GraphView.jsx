import { useEffect, useRef } from "react";
import cytoscape from "cytoscape";

const COLORS = {
  C: "#8a8fa8", N: "#6d8dff", O: "#ff5c7a", F: "#4be08a",
  S: "#ffd166", P: "#ff9a3c", Cl: "#3ee07a", Br: "#d9534f", I: "#c06bff",
};

const ORDER = { SINGLE: 1, DOUBLE: 2, TRIPLE: 3, AROMATIC: 2 };
const SCALE = 70;

export default function GraphView({ atoms, bonds }) {
  const ref = useRef(null);

  useEffect(() => {
    const elements = [
      ...atoms.map((a) => ({
        data: { id: `a${a.id}`, label: a.symbol, color: COLORS[a.symbol] || "#888" },
        // RDKit y axis points up, screen y axis points down
        position: { x: a.x * SCALE, y: -a.y * SCALE },
      })),
      ...bonds.map((b, i) => ({
        data: {
          id: `b${i}`,
          source: `a${b.source}`,
          target: `a${b.target}`,
          width: ORDER[b.type] * 2,
          dashed: b.type === "AROMATIC",
        },
      })),
    ];

    const cy = cytoscape({
      container: ref.current,
      elements,
      layout: { name: "preset", padding: 30 },
            style: [
        {
          selector: "node",
          style: {
            label: "data(label)",
            "background-color": "data(color)",
            "border-width": 2,
            "border-color": "#ffffff",
            color: "#ffffff",
            "text-valign": "center",
            "font-size": 12,
            width: 28,
            height: 28,
            "underlay-color": "data(color)",
            "underlay-opacity": 0.35,
            "underlay-padding": 6,
            "underlay-shape": "ellipse",
          },
        },
        {
          selector: "edge",
          style: { width: "data(width)", "line-color": "rgba(255,255,255,0.55)" },
        },
        { selector: "edge[?dashed]", style: { "line-style": "dashed" } },
      ],
    });

    return () => cy.destroy();
  }, [atoms, bonds]);

  return <div ref={ref} className="graph" />;
}