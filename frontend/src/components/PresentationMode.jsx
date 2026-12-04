import React, { useEffect, useState } from "react";
import { adminApi } from "../api";
import SignUpForm from "./SignUpForm";
import DemoVideo from "./DemoVideo";
import StudyIntro from "./StudyIntro";
import Step1IOPairs from "./Step1IOPairs";
import Step2Trace from "./Step2Trace";
import Step3CounterExample from "./Step3CounterExample";

// Admin-only walkthrough of every study screen, for presenting: nothing has to
// be filled in, and nothing is submitted or logged. The screens are the real
// student components with `presentation` set, which disables their submit
// buttons and skips their on-load API calls.

const STEP_LABELS = ["1. I/O Pairs", "2. Trace", "3. Counter-example"];

const PAGES = [
  { id: "signup", label: "Sign-up" },
  { id: "video", label: "Demo video" },
  { id: "survey", label: "Survey" },
  ...["P1", "P2"].flatMap((problem, i) =>
    STEP_LABELS.map((label, step) => ({
      id: `${problem}-${step}`,
      label: `Problem ${i + 1} · ${label}`,
      problem,
      position: i + 1,
      step,
    }))),
  { id: "done", label: "All done" },
];

const noop = () => {};

export default function PresentationMode({ onExit }) {
  const [variants, setVariants] = useState(null);
  const [error, setError] = useState(null);
  const [index, setIndex] = useState(0);
  const [form, setForm] = useState("direct");
  const [bug, setBug] = useState("buggy1");
  const [language, setLanguage] = useState("");
  const [showAnswers, setShowAnswers] = useState(false);

  useEffect(() => {
    adminApi.presentation()
      .then((res) => setVariants(res.variants))
      .catch((e) => setError(e.message));
  }, []);

  const go = (i) => setIndex(Math.max(0, Math.min(PAGES.length - 1, i)));

  useEffect(() => {
    const onKey = (e) => {
      // Arrow keys belong to a focused field, if there is one.
      if (["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const delta = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (delta) {
        setIndex((i) => Math.max(0, Math.min(PAGES.length - 1, i + delta)));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0); // braces: newer browsers return a Promise here
  }, [index]);

  const page = PAGES[index];
  const variant = page.problem && variants && variants.find(
    (v) => v.problem_key === page.problem && v.form === form && v.bug_kind === bug);
  const languages = [...new Set((variants || []).flatMap((v) => Object.keys(v.description_mixed)))];

  return (
    <div className={"app-shell" + (page.step === 1 ? " wide" : "")}>
      <div className="present-bar">
        <button className="secondary" onClick={() => go(index - 1)} disabled={index === 0}>
          ← Back
        </button>
        <select aria-label="Page" value={index} onChange={(e) => go(Number(e.target.value))}>
          {PAGES.map((p, i) => <option key={p.id} value={i}>{p.label}</option>)}
        </select>
        <button className="secondary" onClick={() => go(index + 1)} disabled={index === PAGES.length - 1}>
          Next →
        </button>
        {page.problem && (
          <>
            <select aria-label="Specification form" value={form} onChange={(e) => setForm(e.target.value)}>
              <option value="direct">Direct</option>
              <option value="contextualized">Contextualized</option>
            </select>
            <select aria-label="Bug" value={bug} onChange={(e) => setBug(e.target.value)}>
              <option value="buggy1">Bug 1</option>
              <option value="buggy2">Bug 2</option>
            </select>
            <select aria-label="Code-mixed language" value={language} onChange={(e) => setLanguage(e.target.value)}>
              <option value="">English only</option>
              {languages.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
            <label>
              <input type="checkbox" checked={showAnswers} onChange={(e) => setShowAnswers(e.target.checked)} />
              Show answers
            </label>
          </>
        )}
        <button className="secondary" onClick={onExit}>Exit</button>
      </div>

      {error && <div className="error-banner">{error}</div>}

      {page.id === "signup" && <SignUpForm presentation onDone={noop} />}
      {page.id === "video" && <DemoVideo onDone={() => go(index + 1)} />}
      {page.id === "survey" && <StudyIntro presentation onRegistered={noop} />}
      {page.id === "done" && (
        <div className="card">
          <h2>All done!</h2>
          <p>
            You've completed all 2 problems in this study. Thank you for your
            time and effort!
          </p>
        </div>
      )}

      {page.problem && !variants && !error && <div className="card">Loading...</div>}
      {page.problem && variants && !variant && (
        <div className="card">This study task is not seeded on the server.</div>
      )}
      {variant && (
        // Keyed so a page or variant change starts from fresh component state
        // (Step 2 sizes its answer boxes on first render).
        <ProblemPage
          key={`${page.id}-${form}-${bug}-${language}`}
          page={page}
          variant={variant}
          language={language}
        />
      )}
      {variant && showAnswers && <Answers step={page.step} variant={variant} />}
    </div>
  );
}

function ProblemPage({ page, variant, language }) {
  const session = {
    session_id: 0, // never sent: presentation components make no session calls
    participant_id: null,
    description: variant.description,
    description_mixed: variant.description_mixed[language] || null,
    function_signature: variant.function_signature,
    input_placeholder: variant.input_placeholder,
    form: variant.form,
    step3_max_attempts: variant.step3_max_attempts,
    step3_attempts_used: 0,
  };
  const m = variant.materials;
  return (
    <>
      <div className="step-indicator">
        <div className="task-progress">Problem {page.position} of 2</div>
        {STEP_LABELS.map((label, i) => (
          <div
            key={label}
            className={"step-dot " + (i === page.step ? "active" : i < page.step ? "done" : "")}
          >
            {label}
          </div>
        ))}
      </div>
      {page.step === 0 && <Step1IOPairs presentation session={session} onCompleted={noop} />}
      {page.step === 1 && (
        <Step2Trace
          presentation
          session={session}
          buggyCode={m.buggy_code}
          traceTables={m.trace_tables}
          dataFlowTables={m.data_flow_tables}
          mutation={null}
          onCompleted={noop}
        />
      )}
      {page.step === 2 && (
        <Step3CounterExample
          presentation
          session={session}
          buggyCode={m.buggy_code}
          onNext={noop}
          hasNextTask={page.position < 2}
        />
      )}
    </>
  );
}

// The answer key for the page on screen.
function Answers({ step, variant }) {
  const { answers, examples } = variant;
  return (
    <div className="card present-answers">
      <h3>Answers (presenter only)</h3>

      {step === 0 && (
        <>
          <p>Example calls offered after a wrong attempt, with the correct output:</p>
          {examples.map((ex) => (
            <div className="result-item" key={ex.call}>{ex.call} → {ex.expected}</div>
          ))}
        </>
      )}

      {step === 1 && (
        <>
          {answers.control_flow.map((t) => (
            <div key={t.call}>
              <h4>Line counts: <code>{t.call}</code></h4>
              {(t.rows || []).map((r) => (
                <div key={r.lineno}>
                  <code>{r.lineno}: {r.line_text}</code> — <strong>{r.truth_count}</strong>
                </div>
              ))}
              <p>Returns <code>{t.final_output ? t.final_output.actual : t.error}</code></p>
            </div>
          ))}
          {answers.data_flow.map((t) => (
            <div key={t.call}>
              <h4>Variable values: <code>{t.call}</code></h4>
              {(t.rows || []).map((r) => (
                <div key={r.step}>
                  Step {r.step}, line {r.lineno}:{" "}
                  <code>
                    {Object.entries(r.cells).map(([name, cell]) => `${name} = ${cell.actual}`).join(", ")}
                  </code>
                </div>
              ))}
              <p>Returns <code>{t.final_output ? t.final_output.actual : t.error}</code></p>
            </div>
          ))}
        </>
      )}

      {step === 2 && answers.counterexamples.map((c) => (
        <div className="result-item" key={c.call}>
          {c.call}: the task requires <strong>{c.correct_output}</strong>, the
          buggy code returns <strong>{c.buggy_output}</strong>
        </div>
      ))}
    </div>
  );
}
