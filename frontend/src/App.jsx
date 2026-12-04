import React, { useState } from "react";
import { api } from "./api";
import TaskIntro from "./components/TaskIntro";
import StudyIntro from "./components/StudyIntro";
import SignUpForm from "./components/SignUpForm";
import DemoVideo from "./components/DemoVideo";
import AdminDashboard from "./components/AdminDashboard";
import PresentationMode from "./components/PresentationMode";
import Step1IOPairs from "./components/Step1IOPairs";
import Step2Trace from "./components/Step2Trace";
import Step3CounterExample from "./components/Step3CounterExample";

const STAGES = {
  SIGNUP: "signup",
  VIDEO: "video",
  INTRO: "intro",
  IO_PAIRS: "io_pairs",
  TRACE: "trace",
  COUNTER_EXAMPLE: "counter_example",
  ALL_DONE: "all_done",
};

// The counterbalanced study is the default entry point. The original
// language-picker flow over the legacy seed tasks stays reachable at
// ?mode=practice. The research dashboard is at ?mode=admin.
const MODE = new URLSearchParams(window.location.search).get("mode");
const PRACTICE_MODE = MODE === "practice";
const ADMIN_MODE = MODE === "admin";

// Set once a student has signed up and watched the demo video, so a reload
// (e.g. to resume) goes straight to the survey, which restores progress.
const ONBOARDED_KEY = "refute_onboarded";
const isOnboarded = () => {
  try { return localStorage.getItem(ONBOARDED_KEY) === "1"; } catch { return false; }
};
const markOnboarded = () => {
  try { localStorage.setItem(ONBOARDED_KEY, "1"); } catch { /* private mode */ }
};

export default function App() {
  const [stage, setStage] = useState(
    PRACTICE_MODE || isOnboarded() ? STAGES.INTRO : STAGES.SIGNUP,
  );
  const [session, setSession] = useState(null);
  const [buggyCode, setBuggyCode] = useState(null);
  const [traceTables, setTraceTables] = useState(null);
  const [dataFlowTables, setDataFlowTables] = useState(null);
  const [mutation, setMutation] = useState(null);
  // The full ordered (by task id) list of tasks for the chosen language,
  // fetched once the first session starts, plus where the student
  // currently sits in it — drives "next problem" advancement in Step 3.
  const [taskList, setTaskList] = useState([]);
  const [taskIndex, setTaskIndex] = useState(0);
  const [nextTaskError, setNextTaskError] = useState(null);
  // Admin only: page through the study screens. Reachable solely from the
  // logged-in dashboard.
  const [presenting, setPresenting] = useState(false);

  const resetTaskState = () => {
    setBuggyCode(null);
    setTraceTables(null);
    setDataFlowTables(null);
    setMutation(null);
  };

  const showMaterials = (m) => {
    setBuggyCode(m.buggy_code);
    setTraceTables(m.trace_tables);
    setDataFlowTables(m.data_flow_tables);
    setMutation({
      lineNumber: m.mutation_line_number,
      newLineText: m.mutation_new_line_text,
      prompt: m.mutation_prompt,
    });
  };

  // Study entry: the server has assigned (or restored) the participant's two
  // problems; resume wherever they left off.
  const handleRegistered = async (res) => {
    resetTaskState();
    setSession(res.session);
    setTaskList(res.assigned_task_ids.map((id) => ({ id })));
    setTaskIndex(res.session.position - 1);
    if (res.stage === "done") {
      setStage(STAGES.ALL_DONE);
    } else if (res.stage === "trace" || res.stage === "counter_example") {
      showMaterials(await api.getStepMaterials(res.session.session_id));
      setStage(res.stage === "trace" ? STAGES.TRACE : STAGES.COUNTER_EXAMPLE);
    } else {
      setStage(STAGES.IO_PAIRS);
    }
  };

  const handleNextTask = async () => {
    const nextIndex = taskIndex + 1;
    if (!session || nextIndex >= taskList.length) {
      setStage(STAGES.ALL_DONE);
      return;
    }
    setNextTaskError(null);
    try {
      const nextSession = await api.startSession(
        session.student_identifier, session.institute, session.language,
        taskList[nextIndex].id,
        session.participant_id, session.participant_id ? nextIndex + 1 : null,
      );
      resetTaskState();
      setSession(nextSession);
      setTaskIndex(nextIndex);
      setStage(STAGES.IO_PAIRS);
    } catch (e) {
      setNextTaskError(e.message);
    }
  };

  const stageOrder = [STAGES.IO_PAIRS, STAGES.TRACE, STAGES.COUNTER_EXAMPLE];
  const stageLabel = {
    [STAGES.IO_PAIRS]: "1. I/O Pairs",
    [STAGES.TRACE]: "2. Trace",
    [STAGES.COUNTER_EXAMPLE]: "3. Counter-example",
  };

  if (ADMIN_MODE) {
    if (presenting) {
      return <PresentationMode onExit={() => setPresenting(false)} />;
    }
    return (
      <div className="app-shell admin-shell">
        <AdminDashboard onPresent={() => setPresenting(true)} />
      </div>
    );
  }

  return (
    // The trace table needs more horizontal room than the rest of the flow.
    <div className={"app-shell" + (stage === STAGES.TRACE ? " wide" : "")}>
      {stageOrder.includes(stage) && (
        <div className="step-indicator">
          {taskList.length > 1 && (
            <div className="task-progress">Problem {taskIndex + 1} of {taskList.length}</div>
          )}
          {stageOrder.map((s) => (
            <div
              key={s}
              className={
                "step-dot " +
                (s === stage ? "active" : stageOrder.indexOf(s) < stageOrder.indexOf(stage) ? "done" : "")
              }
            >
              {stageLabel[s]}
            </div>
          ))}
        </div>
      )}

      {stage === STAGES.SIGNUP && (
        <SignUpForm onDone={() => setStage(STAGES.VIDEO)} />
      )}

      {stage === STAGES.VIDEO && (
        <DemoVideo
          onDone={() => {
            markOnboarded();
            setStage(STAGES.INTRO);
          }}
        />
      )}

      {stage === STAGES.INTRO && !PRACTICE_MODE && (
        <StudyIntro onRegistered={handleRegistered} />
      )}

      {stage === STAGES.INTRO && PRACTICE_MODE && (
        <TaskIntro
          onStarted={async (sess) => {
            setSession(sess);
            try {
              // The whole ordered (by id) task list for this language, so
              // "next problem" (Step 3) knows what comes after this one.
              // Fetched once, up front, rather than re-queried per
              // advancement — the list doesn't change mid-study.
              const allTasks = await api.listTasks();
              const languageTasks = allTasks
                .filter((t) => t.language === sess.language)
                .sort((a, b) => a.id - b.id);
              setTaskList(languageTasks);
              const idx = languageTasks.findIndex((t) => t.id === sess.task_id);
              setTaskIndex(idx >= 0 ? idx : 0);
            } catch {
              // Non-fatal: the study still works for this one task, it just
              // won't offer a "next problem" step afterward.
              setTaskList([]);
            }
            setStage(STAGES.IO_PAIRS);
          }}
        />
      )}

      {stage === STAGES.IO_PAIRS && session && (
        <Step1IOPairs
          session={session}
          onCompleted={(code, tables, dataFlowTables, mutationConfig) => {
            setBuggyCode(code);
            setTraceTables(tables);
            setDataFlowTables(dataFlowTables);
            setMutation(mutationConfig);
            setStage(STAGES.TRACE);
          }}
        />
      )}

      {stage === STAGES.TRACE && session && (
        <Step2Trace
          session={session}
          buggyCode={buggyCode}
          traceTables={traceTables}
          dataFlowTables={dataFlowTables}
          mutation={mutation}
          onCompleted={() => setStage(STAGES.COUNTER_EXAMPLE)}
        />
      )}

      {stage === STAGES.COUNTER_EXAMPLE && session && (
        <Step3CounterExample
          session={session}
          buggyCode={buggyCode}
          onNext={handleNextTask}
          nextError={nextTaskError}
          hasNextTask={taskIndex + 1 < taskList.length}
        />
      )}

      {stage === STAGES.ALL_DONE && (
        <div className="card">
          <h2>All done!</h2>
          <p>
            You've completed all {taskList.length || ""} problems in this
            study. Thank you for your time and effort!
          </p>
        </div>
      )}
    </div>
  );
}
