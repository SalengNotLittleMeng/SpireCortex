import React from "react";
const id = ({ row, col }) => row + ":" + col;
const symbol = (type) =>
  ({
    boss: "王",
    shop: "店",
    merchant: "店",
    elite: "精",
    restsite: "休",
    monster: "战",
    treasure: "宝",
    ancient: "始",
    unknown: "?",
  })[type.toLowerCase().replaceAll("_", "")] || "·";
export default function ActMap({ graph, selected }) {
  if (!graph?.nodes?.length) return null;
  const { nodes } = graph;
  const rows = Math.max(...nodes.map((n) => n.coord.row));
  const width = 54 * (1 + Math.max(...nodes.map((n) => n.coord.col)));
  const x = (c) => 27 + 54 * c.col,
    y = (c) => 16 + (rows - c.row) * 32;
  const path = selected?.path || [];
  return (
    <details open>
      <summary>本章地图 · 金色为建议路线 · 从下往上读</summary>
      <svg
        viewBox={"0 0 " + width + " " + (rows * 32 + 32)}
        style={{
          display: "block",
          maxWidth: 440,
          margin: "auto",
          width: "100%",
        }}
        aria-label="当前章节路线"
      >
        {nodes.flatMap((n) =>
          (n.children || []).map((c) => {
            const i = path.indexOf(id(n.coord));
            const active = i >= 0 && path[i + 1] === id(c);
            return (
              <line
                key={id(n.coord) + "-" + id(c)}
                x1={x(n.coord)}
                y1={y(n.coord)}
                x2={x(c)}
                y2={y(c)}
                stroke={active ? "#ffcf80" : "#50676c"}
                strokeWidth={active ? 3 : 1.3}
              />
            );
          }),
        )}
        {nodes.map(({ coord: c, type, visited }) => (
          <g key={id(c)} transform={"translate(" + x(c) + " " + y(c) + ")"}>
            <title>{type + " " + id(c)}</title>
            <circle
              r="11"
              fill={
                path.includes(id(c))
                  ? "#ffcf80"
                  : visited
                    ? "#82e0c1"
                    : "#35494e"
              }
            />
            <text
              y="4"
              textAnchor="middle"
              fontSize="12"
              fill={visited || path.includes(id(c)) ? "#182429" : "white"}
            >
              {symbol(type)}
            </text>
          </g>
        ))}
      </svg>
    </details>
  );
}
