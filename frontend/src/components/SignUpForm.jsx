import React, { useState } from "react";
import { api } from "../api";
import { SIGNUP_LOCALES, DEFAULT_SIGNUP_LOCALE } from "../signupLocales";

// Contact details are stored on their own
// (backend models.SignUp), never linked to the study responses.
const INSTITUTES = ["IITRAM", "PSG iTech", "JNTU-GV", "DHAW", "UCEN"];
const LANGUAGES = ["Python"];

// The consent statements are a list in each locale (signupLocales/*.js); all
// must be ticked. The backend stores the exact texts agreed to and the language.

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function RadioGroup({ name, options, value, onChange }) {
  return (
    <div className="choice-group">
      {options.map((o) => (
        <label key={o} className="choice">
          <input type="radio" name={name} value={o} checked={value === o}
                 onChange={() => onChange(o)} />
          {o}
        </label>
      ))}
    </div>
  );
}

export default function SignUpForm({ onDone, presentation = false }) {
  // The page is always English; only the consent section follows the picker.
  const [locale, setLocale] = useState("");   // nothing shown until a language is chosen
  const t = SIGNUP_LOCALES[DEFAULT_SIGNUP_LOCALE];
  const c = locale ? SIGNUP_LOCALES[locale] : null;
  const [fullName, setFullName] = useState("");
  const [rollNumber, setRollNumber] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [institute, setInstitute] = useState("");
  const [programme, setProgramme] = useState("");
  const [language, setLanguage] = useState("");
  const [consents, setConsents] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [submitted, setSubmitted] = useState(false);

  // Sign-up stays disabled until a consent language is chosen and every statement is ticked.
  const consentComplete = !!c && c.consents.every((_, i) => consents[i]);

  const handleSubmit = async () => {
    if (!fullName.trim()) return setError(t.errors.name);
    if (!rollNumber.trim()) return setError(t.errors.roll);
    if (!EMAIL_RE.test(email.trim())) return setError(t.errors.email);
    if (!institute) return setError(t.errors.institute);
    if (!programme.trim()) return setError(t.errors.programme);
    if (!language) return setError(t.errors.language);
    if (!c) return setError(t.errors.consentLanguage);
    if (!c.consents.every((_, i) => consents[i])) return setError(t.errors.consents);
    setLoading(true);
    setError(null);
    try {
      await api.signUp({
        full_name: fullName.trim(),
        roll_number: rollNumber.trim(),
        email: email.trim(),
        phone: phone.trim() || null,
        institute,
        programme_branch: programme.trim(),
        programming_language: language,
        consent_language: locale,
        consent_statements: c.consents,   // exact text agreed to, in the language shown
      });
      setSubmitted(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  if (submitted) {
    return (
      <div className="card">
        <h2>{t.thanksTitle}</h2>
        <p>{t.thanks}</p>
        <button onClick={onDone}>{t.continue}</button>
      </div>
    );
  }

  return (
    <div className="card">
      <h1>{t.title}</h1>
      <p>{t.intro}</p>
      <p><strong>{t.involvesLabel}</strong> {t.involves}</p>
      <p>{t.voluntary}</p>
      <p>{t.signupOnly}</p>
      <p><strong>{t.coordinatorsLabel}</strong></p>
      <ol>
        {t.coordinators.map((c) => <li key={c}>{c}</li>)}
      </ol>

      <h3 className="form-section">{t.eligibilityHeading}</h3>
      <p>{t.eligibility}</p>

      <h3 className="form-section">{t.detailsHeading}</h3>
      <p className="hint">{t.detailsHint}</p>

      <label htmlFor="su-name">{t.fullName}</label>
      <input id="su-name" type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} />

      <label htmlFor="su-roll">{t.rollNumber}</label>
      <input id="su-roll" type="text" value={rollNumber} onChange={(e) => setRollNumber(e.target.value)} />

      <label htmlFor="su-email">{t.email}</label>
      <input id="su-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />

      <label htmlFor="su-phone">{t.phone}</label>
      <p className="hint">{t.phoneHint}</p>
      <input id="su-phone" type="text" value={phone} onChange={(e) => setPhone(e.target.value)} />

      <label>{t.institute}</label>
      <RadioGroup name="su-institute" options={INSTITUTES} value={institute} onChange={setInstitute} />

      <label htmlFor="su-programme">{t.programme}</label>
      <input id="su-programme" type="text" value={programme} onChange={(e) => setProgramme(e.target.value)} />

      <label>{t.language}</label>
      <RadioGroup name="su-language" options={LANGUAGES} value={language} onChange={setLanguage} />

      <h3 className="form-section">{t.submitHeading}</h3>
      <p><strong>{t.benefitsLabel}</strong> {t.benefits}</p>
      <p><strong>{t.wageLabel}</strong> {t.wage}</p>

      <h3 className="form-section">{t.confirmAll}</h3>
      <label htmlFor="su-locale">{t.languagePicker} *</label>
      <select id="su-locale" value={locale} onChange={(e) => setLocale(e.target.value)}>
        <option value="" disabled>{t.selectLanguage}</option>
        {Object.entries(SIGNUP_LOCALES).map(([code, l]) => (
          <option key={code} value={code}>{l.label}</option>
        ))}
      </select>

      {c && (
        <>
          <h3 className="form-section">{c.confirmAll}</h3>
          {(c.consentHeader || []).map((line) => <p key={line}>{line}</p>)}
          <p>{c.consentIntro}</p>
          <div className="choice-group">
            {c.consents.map((text, i) => (
              <label key={i} className="choice">
                <input
                  type="checkbox" checked={!!consents[i]}
                  onChange={(e) => setConsents({ ...consents, [i]: e.target.checked })}
                />
                {text}
              </label>
            ))}
          </div>
        </>
      )}

      {error && <div className="error-banner">{error}</div>}
      <button onClick={handleSubmit} disabled={presentation || loading || !consentComplete}>
        {loading ? t.submitting : t.submit}
      </button>
    </div>
  );
}
