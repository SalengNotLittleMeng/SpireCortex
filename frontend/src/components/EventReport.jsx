import React from "react";
const names = {
  GOLD: "金币",
  HP: "生命",
  HEAL: "回血",
  MAX_HP: "最大生命",
  DAMAGE: "承受伤害",
  RELIC: "遗物",
  POTION: "药水",
  CARD: "卡牌",
  UPGRADE: "升级",
  REMOVE: "移除",
  TRANSFORM: "变化",
  CURSE: "诅咒",
  COMBAT: "战斗",
  CARD_REWARD: "卡牌奖励",
  ENCHANT: "附魔",
  UNKNOWN: "部分效果未知",
  LOCKED: "锁定",
  PASSIVE: "被动能力",
  NEXT_PAGE: "进入下一页",
  LEAVE: "离开",
  REPEAT: "可继续",
  PROCEED: "继续",
  STATUS: "状态牌",
  ENERGY_PER_TURN: "每回合能量",
  ADD_CARD: "加入卡组",
  DELAYED_RELIC: "延迟获得遗物",
};
function effects(list) {
  return list
    .map((e) =>
      [
        names[e.resource] || e.resource,
        e.amount === "ALL"
          ? "全部"
          : e.amount?.variable ||
            e.amount ||
            (e.amount === null ? "待确认" : ""),
        e.target,
        e.trigger,
        e.interval != null && "间隔 " + e.interval,
        e.combats != null && e.combats + " 场战斗",
        e.poolSize != null && "从 " + e.poolSize + " 张中选择",
      ]
        .filter(Boolean)
        .join(" "),
    )
    .join(" · ");
}
export function Effects({ option }) {
  return (
    <>
      {option.gains.length > 0 && <p>获得　{effects(option.gains)}</p>}
      {option.costs.length > 0 && <p>代价　{effects(option.costs)}</p>}
      {option.effects.length > 0 && <p>其他　{effects(option.effects)}</p>}
    </>
  );
}
export default function EventReport({ data, selected }) {
  if (!data?.options?.length) return null;
  return (
    <section>
      <h3>事件 · {data.title || data.eventId || "当前选项"}</h3>
      <small>
        本机资料 {data.version}　{!data.versionVerified && "版本未核实"} ·
        资源仅为估计
      </small>
      {data.options.map((o) => (
        <article key={o.id}>
          <b>
            {selected === o.id ? "✓ 推荐　" : ""}
            {o.label}
          </b>
          　<small>{o.key || "现场文本"}</small>
          <p>{o.description}</p>
          <Effects option={o} />
          {o.projection && (
            <small>
              预计生命 {o.projection.hp ?? "?"} · 金币{" "}
              {o.projection.gold ?? "?"}　{o.projection.warnings.join(" · ")}
            </small>
          )}
        </article>
      ))}
      {data.rounds?.map((r, i) => (
        <details key={i}>
          <summary>
            第 {i + 1} 次方案比较 · {r.request.actionIds.join(" / ")}
          </summary>
          <pre>{JSON.stringify(r, null, 2)}</pre>
        </details>
      ))}
    </section>
  );
}
