"""
ORM models.

StepEvent is the core timing artifact for the study: every time a step is
shown to the student, and every time they submit for that step, we write a
row with a server timestamp. Duration per attempt = submitted_at - shown_at
for the matching pair, computed in analysis, not stored redundantly.
"""
import enum
import datetime as dt

from sqlalchemy import (
    Column, Integer, String, Text, DateTime, ForeignKey, Boolean, Enum, JSON,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from database import Base


class StepName(str, enum.Enum):
    task_description = "task_description"   # step 1 shown alongside task desc
    io_pairs = "io_pairs"                    # step 1: student gives 3 I/O pairs
    buggy_trace = "buggy_trace"               # step 3 (UI step 2): trace buggy code
    counter_example = "counter_example"       # step 4 (UI step 3): final refutation


class EventType(str, enum.Enum):
    shown = "shown"
    submitted = "submitted"


class Task(Base):
    __tablename__ = "tasks"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, nullable=False)
    # "python" | "c" | "ocaml". Drives which sandbox implementation runs this
    # task's code — see sandbox.py. Only "python" is actually executable
    # today; c/ocaml tasks can exist in the DB (so the home-page language
    # picker has something to enumerate) but running them will fail until
    # each language's execution engine is built.
    language = Column(String, nullable=False, default="python", server_default="python")
    description = Column(Text, nullable=False)          # task description shown in step 1
    function_signature = Column(String, nullable=False)  # e.g. "def max_of_three(a, b, c):"
    correct_code = Column(Text, nullable=False)           # full correct function source
    buggy_code = Column(Text, nullable=False)             # full buggy function source
    # sample inputs shown to the student to trace in step 3 (UI step 2), as a JSON list
    # of call strings, e.g. ["max_of_three(1, 2, 3)", "max_of_three(-1, -5, -2)"]
    # These become the CONTROL-FLOW question: the table hides which lines run.
    trace_sample_inputs = Column(JSON, nullable=False)
    # Optional second set of sample inputs — the DATA-FLOW question. For
    # these, the true execution skeleton (line, order) is given outright and
    # the student only fills in variable values. Must be different calls
    # from trace_sample_inputs: revealing one call's execution path outright
    # is only safe because it isn't the call the control-flow question is
    # hiding. Nullable/empty means "no data-flow question for this task" —
    # purely additive, existing tasks are unaffected.
    trace_data_flow_inputs = Column(JSON, nullable=True)

    # --- step 2 trace-table configuration (all optional; safe defaults) ---
    # Line number(s) within buggy_code that carry the bug, e.g. [5]. Used only
    # for analysis: it lets us score whether the student traced the buggy line
    # itself correctly, which is the metric that separates "misread the code"
    # from "read it fine but couldn't construct a counter-example". Null means
    # that metric is simply not computed for this task.
    buggy_line_numbers = Column(JSON, nullable=True)
    # How many leading rows arrive pre-filled as a worked example (scaffold
    # fading, cf. PLTutor). 1 demonstrates the format without giving anything
    # away; 0 asks for everything.
    trace_prefill_steps = Column(Integer, nullable=False, default=1, server_default="1")
    # When true, drop columns whose value is identical on every row of the
    # DATA-FLOW table (typically parameters that are never reassigned) —
    # control-flow tables have no variable columns at all, so this has no
    # effect on them. Those cells are visible in the call itself and carry
    # no tracing signal, but asking for them is a uniform rule that leaks
    # nothing, so this is off by default.
    trace_omit_unchanged_vars = Column(Boolean, nullable=False, default=False,
                                        server_default="0")

    # --- step 1 example-reveal config (optional, additive) ---
    # Author-curated calls, run against correct_code (never buggy_code —
    # Step 1 is pure spec comprehension). Only the first 2 are ever used.
    # Nullable/empty means "no reveal available for this task".
    io_example_inputs = Column(JSON, nullable=True)

    # --- step 2 mutation-question config (optional, additive) ---
    # A free-text comprehension prompt about a specific line of buggy_code —
    # mutation_prompt is what gates whether the panel shows at all.
    # mutation_new_line_text is itself optional: when set, the prompt is
    # about the line hypothetically CHANGED to this text ("describe the
    # resulting code"); when left null, the prompt is about the line AS
    # GIVEN instead (e.g. "how many times will line N execute?" — the
    # prompt names its own line number in that case). mutation_line_number
    # is kept either way, mainly for analysis. Collect-only, like the rest
    # of Step 2 — no auto-grading, doesn't gate progression.
    mutation_line_number = Column(Integer, nullable=True)
    mutation_new_line_text = Column(Text, nullable=True)
    mutation_prompt = Column(Text, nullable=True)

    # --- WG study design (COMPUTE 2026) — all NULL on legacy tasks ---
    # Each study task row is ONE variant of a problem: one form of the
    # specification crossed with one kind of bug, e.g. "P1_Direct_buggy1".
    # bug_kind/variant_key are analysis metadata and are never sent to the
    # student (the form is, since it decides the Step 3 plausibility notice).
    variant_key = Column(String, nullable=True, index=True)
    problem_key = Column(String, nullable=True)   # "P1" | "P2"
    form = Column(String, nullable=True)          # "direct" | "contextualized"
    bug_kind = Column(String, nullable=True)      # "buggy1" | "buggy2"
    # Code-mixed versions of `description`, keyed by native language code
    # ("te", "ta", "hi", ...). The student only ever receives their own.
    description_mixed = Column(JSON, nullable=True)
    # Python source defining valid(*args) -> None | str, with the same
    # parameters as the task function. None = the input is valid for the task
    # (and, under the contextualized form, plausible in the setting); a string
    # is the reason shown to the student. Run in the sandbox like task code.
    input_validator = Column(Text, nullable=True)
    # Step 3 for study tasks asks for an input plus the output the task
    # requires, with at most this many attempts. Null = legacy Step 3
    # (both predictions, unlimited attempts).
    step3_max_attempts = Column(Integer, nullable=True)
    # Placeholder text for the Step 1 / Step 3 answer boxes, e.g.
    # {"args": "[1, 2, 3], 5", "output": "False"}. Never a counter-example.
    # Null = the frontend's generic placeholders.
    input_placeholder = Column(JSON, nullable=True)

    sessions = relationship("StudySession", back_populates="task")


class Participant(Base):
    """One student in the counterbalanced study. Owns the assignment: which
    two study task variants they see, in which order (see assignment.py)."""
    __tablename__ = "participants"
    __table_args__ = (
        UniqueConstraint("institute", "student_identifier", name="uq_participant_identity"),
        # The n-th participant at an institute takes slot n; the unique key
        # makes two simultaneous registrations collide instead of silently
        # sharing a slot (and so a condition row).
        UniqueConstraint("institute", "slot", name="uq_participant_slot"),
    )

    id = Column(Integer, primary_key=True, index=True)
    student_identifier = Column(String, nullable=False, index=True)
    institute = Column(String, nullable=False, index=True)
    native_language = Column(String, nullable=True)
    schooling_medium = Column(String, nullable=True)
    # Participant questionnaire. Proficiencies are self-rated 1 (novice) to
    # 5 (expert). All nullable: participants registered before an item was
    # added simply have no answer for it.
    english_proficiency = Column(Integer, nullable=True)
    mother_language_proficiency = Column(Integer, nullable=True)
    programming_proficiency = Column(Integer, nullable=True)
    programming_courses = Column(Integer, nullable=True)   # courses taken so far
    age = Column(Integer, nullable=True)                   # years
    gender = Column(String, nullable=True)                 # Female | Male | Other | NoResponse
    slot = Column(Integer, nullable=False)                 # 0-based arrival order at this institute
    condition_row = Column(Integer, nullable=False)        # row of assignment.CONDITIONS
    assigned_task_ids = Column(JSON, nullable=False)       # [first task id, second task id]
    created_at = Column(DateTime, default=dt.datetime.utcnow)

    sessions = relationship("StudySession", back_populates="participant")


class StudySession(Base):
    __tablename__ = "study_sessions"

    id = Column(Integer, primary_key=True, index=True)
    student_identifier = Column(String, nullable=False, index=True)
    # Free string, not a foreign key — chosen from a fixed dropdown in the UI
    # for consistency across entries, but not enforced server-side (same
    # trust level as student_identifier: study metadata, not access control).
    institute = Column(String, nullable=True, index=True)
    task_id = Column(Integer, ForeignKey("tasks.id"), nullable=False)
    created_at = Column(DateTime, default=dt.datetime.utcnow)

    # progression gates - which step the student has unlocked / completed
    io_pairs_completed = Column(Boolean, default=False)
    buggy_trace_completed = Column(Boolean, default=False)
    counter_example_completed = Column(Boolean, default=False)
    # One-time transition, not a completion gate: once the Step 1 example
    # reveal has fired for this session it stays revealed, and submit_io_pairs
    # permanently bars reusing either revealed call for the rest of the session.
    io_examples_shown = Column(Boolean, default=False)

    # Study sessions only: which participant, and whether this is their
    # first or second problem. Null for legacy (language-picker) sessions.
    participant_id = Column(Integer, ForeignKey("participants.id"), nullable=True, index=True)
    position = Column(Integer, nullable=True)

    task = relationship("Task", back_populates="sessions")
    participant = relationship("Participant", back_populates="sessions")
    events = relationship("StepEvent", back_populates="session")


class StepEvent(Base):
    __tablename__ = "step_events"

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("study_sessions.id"), nullable=False, index=True)
    step = Column(Enum(StepName), nullable=False)
    event_type = Column(Enum(EventType), nullable=False)
    timestamp = Column(DateTime, default=dt.datetime.utcnow, index=True)
    attempt_number = Column(Integer, default=1)  # increments on repeated 'submitted' for same step
    is_correct = Column(Boolean, nullable=True)  # null for 'shown' events / non-gated steps
    payload = Column(JSON, nullable=True)         # raw submission content + per-item results

    session = relationship("StudySession", back_populates="events")


class SpecViewEvent(Base):
    """Which version of the specification (English or code-mixed) the student
    switched to, and when. One row when a step first shows the spec (always
    "en") and one per toggle after that. Kept out of StepEvent so the
    StepName/EventType enums (native types on Postgres) don't change."""
    __tablename__ = "spec_view_events"

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("study_sessions.id"), nullable=False, index=True)
    step = Column(String, nullable=False)      # "io_pairs" | "counter_example"
    version = Column(String, nullable=False)   # "en" | "mixed"
    timestamp = Column(DateTime, default=dt.datetime.utcnow, index=True)


class SignUp(Base):
    """Pre-study sign-up (contact details). Deliberately NOT linked to
    Participant: the sign-up text promises contact details are kept
    separately from study responses."""
    __tablename__ = "signups"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String, nullable=False)
    roll_number = Column(String, nullable=False)
    email = Column(String, nullable=False)
    phone = Column(String, nullable=True)
    institute = Column(String, nullable=False)              # IITRAM | PSG iTech | JNTU-GV | DHAW | UCEN
    programme_branch = Column(String, nullable=False)       # e.g. "B.Tech CSE"
    programming_language = Column(String, nullable=False)   # Python
    # Consent: the language the form was shown in and the exact statements
    # ticked (the API only accepts a sign-up with every statement agreed).
    # Null for sign-ups made before the full consent form existed.
    consent_language = Column(String, nullable=True)
    consent_statements = Column(JSON, nullable=True)
    created_at = Column(DateTime, default=dt.datetime.utcnow)
