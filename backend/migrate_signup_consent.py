"""
Migrate an existing DB's signups table for the full consent form:
  - add signups.consent_language and signups.consent_statements
  - backfill existing sign-ups as having agreed to all nine current consent
    statements (English), before the flags that recorded consent are dropped
  - drop the retired consent_signup_only / consent_voluntary / consent_contact
    flags (NOT NULL, so leaving them would make new sign-ups fail to insert)

Idempotent:

    python migrate_signup_consent.py
"""
from sqlalchemy import JSON, Boolean, Column, Integer, MetaData, String, Table, inspect, text, update

from database import engine

ADD = {"consent_language": "VARCHAR", "consent_statements": "JSON"}

# The nine consent statements of the current form (English, from
# frontend/src/signupLocales/en.js), recorded as agreed for existing sign-ups.
CONSENT_STATEMENTS = [
    "I have read, or had explained to me, the Participant Information Sheet and had an opportunity to ask questions.",
    "I understand the study activities and the information recorded, including answers, timings, language switches and survey responses.",
    "I understand participation is voluntary and that declining or stopping will not affect my grades or academic standing.",
    "I understand the possible discomforts and that personal benefit is not guaranteed.",
    "I understand how response data, recruitment details and consent forms will be kept separately and accessed by authorised researchers.",
    "I understand that I will receive no payment or academic credit.",
    "I know who to contact locally or at IITRAM with questions or concerns.",
    "I confirm that I am enrolled in CS1.",
    "I freely agree to participate in this study.",
]
DROP = ["consent_signup_only", "consent_voluntary", "consent_contact"]


def main():
    inspector = inspect(engine)
    if "signups" not in inspector.get_table_names():
        print("no signups table yet - create_all will build it with these columns")
        return
    existing = {c["name"] for c in inspector.get_columns("signups")}
    with engine.begin() as conn:
        for name, ddl in ADD.items():
            if name in existing:
                print(f"signups.{name} already present; skipping")
                continue
            conn.execute(text(f"ALTER TABLE signups ADD COLUMN {name} {ddl}"))
            print(f"added signups.{name}")
        if all(n in existing for n in DROP):
            signups = Table(
                "signups", MetaData(),
                Column("id", Integer, primary_key=True),
                Column("consent_signup_only", Boolean),
                Column("consent_voluntary", Boolean),
                Column("consent_contact", Boolean),
                Column("consent_language", String),
                Column("consent_statements", JSON),
            )
            # Only rows that ticked all three flags and have no statements yet.
            res = conn.execute(
                update(signups)
                .where(signups.c.consent_statements.is_(None),
                       signups.c.consent_signup_only.is_(True),
                       signups.c.consent_voluntary.is_(True),
                       signups.c.consent_contact.is_(True))
                .values(consent_statements=CONSENT_STATEMENTS, consent_language="en")
            )
            print(f"backfilled consent for {res.rowcount} existing sign-up(s)")
        for name in DROP:
            if name not in existing:
                print(f"signups.{name} already gone; skipping")
                continue
            conn.execute(text(f"ALTER TABLE signups DROP COLUMN {name}"))
            print(f"dropped signups.{name}")


if __name__ == "__main__":
    main()
