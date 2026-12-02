import React, { useEffect, useMemo, useState } from "react";
import { adminApi } from "../api";

// Institute-wise charts for the admin dashboard, computed client-side from the
// per-session rows (/api/admin/responses). They always compare every
// institute, so only the completion filter applies here.

// Categorical slots 1-3 and an ordinal blue ramp from the validated reference
// palette (dataviz skill). Light orange/aqua sit under 3:1 on white, so every
// bar carries a visible value label and each chart has a table view.
const SERIES = ["#257de0", "#f47230", "#00b894"];
const ORDINAL = { both: "#0f4a96", one: "#257de0", none: "#84b9f3" };

const median = (xs) => {
  const v = xs.filter((x) => x !== null && x !== undefined).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};
const mean = (xs) => {
  const v = xs.filter((x) => x !== null && x !== undefined);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
// k of n as a percentage, or null when there is nothing to rate.
const rate = (rows, pred) => {
  const k = rows.filter(pred).length;
  return { value: rows.length ? (100 * k) / rows.length : null, k, n: rows.length };
};

function byInstitute(rows) {
  const groups = new Map();
  rows.forEach((r) => {
    if (!groups.has(r.institute)) groups.set(r.institute, []);
    groups.get(r.institute).push(r);
  });
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
}

function useTooltip() {
  const [tip, setTip] = useState(null);
  const show = (e, text) => {
    const box = e.currentTarget.closest(".chart").getBoundingClientRect();
    const src = e.clientX !== undefined && e.type.startsWith("mouse")
      ? { x: e.clientX, y: e.clientY }
      : (() => { const b = e.currentTarget.getBoundingClientRect(); return { x: b.right, y: b.top }; })();
    setTip({ x: src.x - box.left, y: src.y - box.top, text });
  };
  const hide = () => setTip(null);
  const node = tip && (
    <div className="chart-tooltip" style={{ left: tip.x, top: tip.y }} role="status">{tip.text}</div>
  );
  return { show, hide, node };
}

function Legend({ items }) {
  return (
    <div className="chart-legend">
      {items.map((s) => (
        <span key={s.label}><i style={{ background: s.color }} />{s.label}</span>
      ))}
    </div>
  );
}

// Data table behind a chart: the accessible / exact view of the same numbers.
function DataTable({ columns, rows }) {
  return (
    <details className="chart-table">
      <summary>Show table</summary>
      <div className="table-scroll">
        <table className="admin-table">
          <thead><tr>{columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}
          </tbody>
        </table>
      </div>
    </details>
  );
}

const niceMax = (v) => {
  if (!v || v <= 0) return 1;
  const step = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / step) * step;
};

// Grouped horizontal bars: one group per institute, one bar per series.
// groups: [{ label, cells: [{ value, text, tip }] }] aligned with `series`.
function GroupedBars({ series, groups, max, tickFmt }) {
  const { show, hide, node } = useTooltip();
  const top = max ?? niceMax(Math.max(0, ...groups.flatMap((g) => g.cells.map((c) => c.value || 0))));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * top);
  return (
    <div className="chart" onMouseLeave={hide}>
      {series.length > 1 && <Legend items={series} />}
      <div className="bar-plot">
        <div className="bar-grid" aria-hidden="true">
          {ticks.map((t) => <span key={t} style={{ left: `${(100 * t) / top}%` }} />)}
        </div>
        {groups.map((g) => (
          <div className="bar-group" key={g.label}>
            <div className="bar-group-label">{g.label}</div>
            <div className="bar-group-bars">
              {g.cells.map((c, i) => (
                <div className="bar-row" key={series[i].label}>
                  {c.value === null ? (
                    <span className="bar-value">— no data</span>
                  ) : (
                    <>
                      <div
                        className="bar"
                        tabIndex={0}
                        aria-label={`${g.label}, ${series[i].label}: ${c.tip}`}
                        style={{ width: `${Math.max(0.5, (100 * c.value) / top)}%`, background: series[i].color }}
                        onMouseMove={(e) => show(e, `${g.label} · ${series[i].label}: ${c.tip}`)}
                        onFocus={(e) => show(e, `${g.label} · ${series[i].label}: ${c.tip}`)}
                        onBlur={hide}
                      />
                      <span className="bar-value">{c.text}</span>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
        <div className="bar-axis" aria-hidden="true">
          {ticks.map((t) => <span key={t} style={{ left: `${(100 * t) / top}%` }}>{tickFmt(t)}</span>)}
        </div>
      </div>
      {node}
    </div>
  );
}

// One tall segmented bar per institute: its participants split by how many
// problems they finished. Widths are shares; counts printed inside.
function CompletionBars({ groups }) {
  const { show, hide, node } = useTooltip();
  const parts = [
    { key: "both", label: "Finished both", color: ORDINAL.both, ink: "#fff" },
    { key: "one", label: "Finished one", color: ORDINAL.one, ink: "#fff" },
    { key: "none", label: "Finished none", color: ORDINAL.none, ink: "#0b0b0b" },
  ];
  return (
    <div className="chart" onMouseLeave={hide}>
      <Legend items={parts} />
      <div className="seg-plot">
        {groups.map((g) => (
          <div className="seg-row" key={g.label}>
            <div className="bar-group-label">{g.label}</div>
            <div className="seg-bar" role="img"
                 aria-label={`${g.label}: ${parts.map((p) => `${p.label} ${g.counts[p.key]}`).join(", ")}`}>
              {parts.filter((p) => g.counts[p.key] > 0).map((p) => {
                const pct = (100 * g.counts[p.key]) / g.total;
                const tip = `${g.label} · ${p.label}: ${g.counts[p.key]} of ${g.total} (${Math.round(pct)}%)`;
                return (
                  <div
                    key={p.key}
                    className="seg"
                    tabIndex={0}
                    aria-label={tip}
                    style={{ width: `${pct}%`, background: p.color, color: p.ink }}
                    onMouseMove={(e) => show(e, tip)}
                    onFocus={(e) => show(e, tip)}
                    onBlur={hide}
                  >
                    {pct >= 8 ? g.counts[p.key] : ""}
                  </div>
                );
              })}
            </div>
            <span className="bar-value">{g.total}</span>
          </div>
        ))}
      </div>
      {node}
    </div>
  );
}

const pctText = (r) => (r.value === null ? "—" : `${Math.round(r.value)}%`);
const pctTip = (r, of) => (r.value === null ? "no data" : `${Math.round(r.value)}% (${r.k} of ${r.n} ${of})`);
const minutes = (s) => (s === null ? null : s / 60);
const minText = (m) => (m === null ? "—" : `${m.toFixed(1)} min`);

function Section({ title, note, children }) {
  return (
    <section className="admin-section">
      <h3>{title}</h3>
      {note && <p className="admin-note">{note}</p>}
      {children}
    </section>
  );
}

export default function AdminCharts({ completion, onError }) {
  const [rows, setRows] = useState(null);

  useEffect(() => {
    let live = true;
    adminApi.responses({ completion })
      .then((r) => { if (live) setRows(r); })
      .catch((e) => { if (live) onError(e); });
    return () => { live = false; };
  }, [completion, onError]);

  const data = useMemo(() => {
    if (!rows) return null;
    return byInstitute(rows).map(([institute, rs]) => {
      const perParticipant = new Map();
      rs.forEach((r) => perParticipant.set(r.participant_id, (perParticipant.get(r.participant_id) || 0) + (r.s3_closed ? 1 : 0)));
      const counts = { both: 0, one: 0, none: 0 };
      perParticipant.forEach((n) => { counts[n >= 2 ? "both" : n === 1 ? "one" : "none"] += 1; });
      const closed = rs.filter((r) => r.s3_closed);
      const s1 = rs.filter((r) => r.s1_attempts > 0);
      const s2 = rs.filter((r) => r.s2_cell_accuracy !== null && r.s2_cell_accuracy !== undefined);
      const s2Mean = mean(s2.map((r) => r.s2_cell_accuracy));
      return {
        institute,
        participants: perParticipant.size,
        counts,
        s1: rate(s1, (r) => r.s1_first_correct),
        s2: { value: s2Mean, n: s2.length },
        s3: rate(closed, (r) => r.s3_success),
        direct: rate(closed.filter((r) => r.form === "direct"), (r) => r.s3_success),
        context: rate(closed.filter((r) => r.form === "contextualized"), (r) => r.s3_success),
        t1: minutes(median(rs.map((r) => r.s1_seconds))),
        t2: minutes(median(rs.map((r) => r.s2_seconds))),
        t3: minutes(median(rs.map((r) => r.s3_seconds))),
        mixed: rate(rs, (r) => r.switched_to_mixed),
      };
    });
  }, [rows]);

  if (!data) return <p className="admin-note">Loading charts...</p>;
  if (!data.length) return <p className="admin-note">No data for this filter yet.</p>;

  const pctAxis = (t) => `${Math.round(t)}%`;
  const stepSeries = [
    { label: "Step 1 · correct on 1st try", color: SERIES[0] },
    { label: "Step 2 · trace accuracy", color: SERIES[1] },
    { label: "Step 3 · refuted", color: SERIES[2] },
  ];
  const formSeries = [
    { label: "Direct", color: SERIES[0] },
    { label: "Contextualized", color: SERIES[1] },
  ];
  const timeSeries = [
    { label: "Step 1", color: SERIES[0] },
    { label: "Step 2", color: SERIES[1] },
    { label: "Step 3", color: SERIES[2] },
  ];

  return (
    <>
      <p className="admin-note">
        Every chart compares all institutes; the institute filter above does not apply here.
        Hover or focus a bar for exact numbers.
      </p>

      <Section title="Participants by problems finished"
               note="Share of each institute's participants; the number at the right is the institute's total.">
        <CompletionBars groups={data.map((d) => ({ label: d.institute, counts: d.counts, total: d.participants }))} />
        <DataTable
          columns={["Institute", "Participants", "Finished both", "Finished one", "Finished none"]}
          rows={data.map((d) => [d.institute, d.participants, d.counts.both, d.counts.one, d.counts.none])}
        />
      </Section>

      <Section title="Performance at each step"
               note="Step 1: problems answered correctly on the first submission. Step 2: mean share of trace cells right. Step 3: refuted, over finished problems.">
        <GroupedBars
          series={stepSeries}
          max={100}
          tickFmt={pctAxis}
          groups={data.map((d) => ({
            label: d.institute,
            cells: [
              { value: d.s1.value, text: pctText(d.s1), tip: pctTip(d.s1, "problems") },
              { value: d.s2.value, text: d.s2.value === null ? "—" : `${Math.round(d.s2.value)}%`,
                tip: d.s2.value === null ? "no data" : `${d.s2.value.toFixed(1)}% mean over ${d.s2.n} traces` },
              { value: d.s3.value, text: pctText(d.s3), tip: pctTip(d.s3, "finished problems") },
            ],
          }))}
        />
        <DataTable
          columns={["Institute", "Step 1 correct 1st try", "Step 2 trace accuracy", "Step 3 refuted"]}
          rows={data.map((d) => [d.institute, pctTip(d.s1, "problems"),
            d.s2.value === null ? "—" : `${d.s2.value.toFixed(1)}% (${d.s2.n} traces)`, pctTip(d.s3, "finished")])}
        />
      </Section>

      <Section title="Refuted by form of the task description"
               note="Share of finished problems refuted, Direct vs Contextualized wording.">
        <GroupedBars
          series={formSeries}
          max={100}
          tickFmt={pctAxis}
          groups={data.map((d) => ({
            label: d.institute,
            cells: [
              { value: d.direct.value, text: pctText(d.direct), tip: pctTip(d.direct, "finished problems") },
              { value: d.context.value, text: pctText(d.context), tip: pctTip(d.context, "finished problems") },
            ],
          }))}
        />
        <DataTable
          columns={["Institute", "Direct", "Contextualized"]}
          rows={data.map((d) => [d.institute, pctTip(d.direct, "finished"), pctTip(d.context, "finished")])}
        />
      </Section>

      <Section title="Median time per step" note="Minutes, median over problems that reached the step.">
        <GroupedBars
          series={timeSeries}
          tickFmt={(t) => `${Math.round(t)} min`}
          groups={data.map((d) => ({
            label: d.institute,
            cells: [d.t1, d.t2, d.t3].map((m) => ({ value: m, text: minText(m), tip: minText(m) })),
          }))}
        />
        <DataTable
          columns={["Institute", "Step 1", "Step 2", "Step 3"]}
          rows={data.map((d) => [d.institute, minText(d.t1), minText(d.t2), minText(d.t3)])}
        />
      </Section>

      <Section title="Switched to the local-language description"
               note="Share of problems where the student opened the code-mixed version at least once.">
        <GroupedBars
          series={[{ label: "Switched", color: SERIES[0] }]}
          max={100}
          tickFmt={pctAxis}
          groups={data.map((d) => ({
            label: d.institute,
            cells: [{ value: d.mixed.value, text: pctText(d.mixed), tip: pctTip(d.mixed, "problems") }],
          }))}
        />
        <DataTable
          columns={["Institute", "Switched to local language"]}
          rows={data.map((d) => [d.institute, pctTip(d.mixed, "problems")])}
        />
      </Section>
    </>
  );
}
