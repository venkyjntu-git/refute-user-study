import React, { useMemo, useState } from "react";

// Time tab: per student, the time spent on each step of each problem, and
// where and when they stopped. Uses the per-session rows already loaded for
// the dashboard (so both filters apply). A step the student stopped on is
// timed from when it was shown to their last recorded activity.

const STOP_LABEL = { step1: "Step 1", step2: "Step 2", step3: "Step 3" };

const fmtDur = (s) => {
  if (s === null || s === undefined) return "—";
  const t = Math.round(s);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
};

// Server timestamps are naive UTC; show them in the viewer's local time.
const fmtWhen = (iso) => {
  if (!iso) return "—";
  const d = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
  return d.toLocaleString(undefined, {
    day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
  });
};

function outcome(r) {
  if (r.stopped_at !== "finished") return { text: `Gave up at ${STOP_LABEL[r.stopped_at]}`, kind: "gave-up" };
  return r.s3_success
    ? { text: "Refuted", kind: "refuted" }
    : { text: "Out of attempts", kind: "attempts" };
}

// A step cell: the time, marked when it is the step the student stopped on.
function StepCell({ r, step, seconds }) {
  const stoppedHere = r.stopped_at === step;
  return (
    <td className={stoppedHere ? "time-stopped" : undefined}
        title={stoppedHere ? "Stopped on this step: time until last activity" : undefined}>
      {fmtDur(seconds)}{stoppedHere && " ⏹"}
    </td>
  );
}

export default function AdminTimes({ rows }) {
  const [query, setQuery] = useState("");

  const students = useMemo(() => {
    const byPid = new Map();
    rows.forEach((r) => {
      if (!byPid.has(r.participant_id)) byPid.set(r.participant_id, []);
      byPid.get(r.participant_id).push(r);
    });
    return [...byPid.values()]
      .map((rs) => rs.sort((a, b) => a.position - b.position))
      .sort((a, b) => a[0].institute.localeCompare(b[0].institute)
        || a[0].student_identifier.localeCompare(b[0].student_identifier));
  }, [rows]);

  const shown = students.filter((rs) =>
    !query.trim() || rs[0].student_identifier.toLowerCase().includes(query.trim().toLowerCase()));

  // Where the problems ended, over everything the filters selected.
  const ends = { step1: 0, step2: 0, step3: 0, refuted: 0, attempts: 0, notStarted: 0 };
  students.forEach((rs) => {
    rs.forEach((r) => {
      if (r.stopped_at !== "finished") ends[r.stopped_at] += 1;
      else ends[r.s3_success ? "refuted" : "attempts"] += 1;
    });
    if (rs.length === 1 && rs[0].stopped_at === "finished") ends.notStarted += 1;
  });

  return (
    <section className="admin-section">
      <h3>Time per student ({students.length} students)</h3>
      <p className="admin-note">
        Times are minutes:seconds from when a step was first shown to when it was
        completed. ⏹ marks the step a student stopped on, timed up to their last
        recorded activity. Last activity is in your local time. The institute and
        completion filters apply.
      </p>

      <div className="stat-row">
        <div className="stat"><span>{ends.step1}</span>gave up at Step 1</div>
        <div className="stat"><span>{ends.step2}</span>gave up at Step 2</div>
        <div className="stat"><span>{ends.step3}</span>gave up at Step 3</div>
        <div className="stat"><span>{ends.attempts}</span>out of Step 3 attempts</div>
        <div className="stat"><span>{ends.notStarted}</span>never started problem 2</div>
      </div>

      <input
        type="text"
        className="time-search"
        placeholder="Filter by student ID…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Filter by student ID"
      />

      <div className="table-scroll">
        <table className="admin-table time-table">
          <thead>
            <tr>
              <th>Student</th>
              <th>Institute</th>
              <th>Problem</th>
              <th>Step 1</th>
              <th>Step 2</th>
              <th>Step 3</th>
              <th>Problem total</th>
              <th>Outcome</th>
              <th>Last activity</th>
              <th>Student total</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr><td colSpan={10} className="admin-empty">No students match.</td></tr>
            )}
            {shown.map((rs) => {
              // A student who finished problem 1 but has no second session
              // never opened problem 2: show that as its own row.
              const missingSecond = rs.length === 1 && rs[0].stopped_at === "finished";
              const span = rs.length + (missingSecond ? 1 : 0);
              const total = rs.reduce((a, r) => a + (r.total_seconds || 0), 0);
              return (
                <React.Fragment key={rs[0].participant_id}>
                  {rs.map((r, i) => {
                    const o = outcome(r);
                    return (
                      <tr key={r.session_id} className={i === 0 ? "student-first" : undefined}>
                        {i === 0 && <td rowSpan={span}><strong>{r.student_identifier}</strong></td>}
                        {i === 0 && <td rowSpan={span} className="time-institute">{r.institute}</td>}
                        <td>
                          {r.position}. {r.problem}
                          <span className="time-sub">{r.form === "contextualized" ? "Contextualized" : "Direct"}</span>
                        </td>
                        <StepCell r={r} step="step1" seconds={r.t1_seconds} />
                        <StepCell r={r} step="step2" seconds={r.t2_seconds} />
                        <StepCell r={r} step="step3" seconds={r.t3_seconds} />
                        <td>{fmtDur(r.total_seconds)}</td>
                        <td><span className={`time-outcome ${o.kind}`}>{o.text}</span></td>
                        <td>{fmtWhen(r.last_activity_at)}</td>
                        {i === 0 && <td rowSpan={span}><strong>{fmtDur(total)}</strong></td>}
                      </tr>
                    );
                  })}
                  {missingSecond && (
                    <tr>
                      <td>2. —</td>
                      <td colSpan={4} className="admin-empty">Not started</td>
                      <td><span className="time-outcome gave-up">Gave up before problem 2</span></td>
                      <td>—</td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
