// Registry of sign-up / consent languages. To add one (e.g. Marathi):
//   1. copy en.js (full translation) or ta.js (consent text only) to mr.js
//   2. import it below and add it to LOCALES
// Any key a locale doesn't define falls back to English, so a language can be
// added with just the consent text and filled in further later.
// The language picker on the form is built from this list.
import en from "./en";
import de from "./de";
import ta from "./ta";
import te from "./te";
import hi from "./hi";
import gu from "./gu";

const LOCALES = { en, de, ta, te, hi, gu };

export const SIGNUP_LOCALES = Object.fromEntries(
  Object.entries(LOCALES).map(([code, l]) => [code, { ...en, ...l }])
);
export const DEFAULT_SIGNUP_LOCALE = "en";
