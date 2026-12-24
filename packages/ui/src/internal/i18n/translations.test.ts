import { describe, test, expect } from 'vitest';
import { createIntl } from 'react-intl';
import { getTranslations } from './translations.js';
import {
  actionMessages,
  appMessages,
  billingMessages,
  creditsMessages,
  loadMessages,
  subscriptionMessages,
} from './messages.js';

const EXPECTED_LOCALES = [
  'ar',
  'de',
  'es',
  'es-419',
  'fr',
  'id',
  'it',
  'ja',
  'ko',
  'ms',
  'nl',
  'pl',
  'pt-BR',
  'ro',
  'sv',
  'th',
  'tr',
  'vi',
];

// Every message the SDK ships, derived from the definitions so coverage can't
// silently drift when a message is added.
const ALL_MESSAGES: { id: string; defaultMessage: string }[] = [
  ...Object.values(creditsMessages),
  ...Object.values(subscriptionMessages),
  ...Object.values(billingMessages),
  ...Object.values(actionMessages),
  ...Object.values(appMessages),
  ...Object.values(loadMessages),
];

// The one message that uses an ICU select (the cadence-attributed credits
// used); its `{...}` blocks aren't simple argument placeholders, so it gets a
// dedicated structural check below.
const SELECT_MESSAGE_ID = 'canup.credits.used';

/** Simple `{name}` argument placeholders referenced by a message. */
function placeholders(message: string): Set<string> {
  return new Set([...message.matchAll(/\{([a-zA-Z]+)\}/g)].map((m) => m[1]));
}

describe('translations', () => {
  test('all 18 non-English locales have translations', () => {
    for (const locale of EXPECTED_LOCALES) {
      const messages = getTranslations(locale);
      expect(Object.keys(messages).length, `${locale} should have translations`).toBeGreaterThan(0);
    }
  });

  test('every message is translated in every locale', () => {
    for (const locale of EXPECTED_LOCALES) {
      const messages = getTranslations(locale);
      for (const { id } of ALL_MESSAGES) {
        expect(messages[id], `${locale} missing ${id}`).toBeDefined();
        expect(typeof messages[id], `${locale}/${id} should be a string`).toBe('string');
      }
    }
  });

  test('each translation preserves the same {placeholders} as the English source', () => {
    for (const locale of EXPECTED_LOCALES) {
      const messages = getTranslations(locale);
      for (const { id, defaultMessage } of ALL_MESSAGES) {
        if (id === SELECT_MESSAGE_ID) continue; // handled structurally below
        expect(placeholders(messages[id]), `${locale}/${id}`).toEqual(placeholders(defaultMessage));
      }
    }
  });

  test('the credits-used select keeps its ICU structure and placeholders in every locale', () => {
    for (const locale of EXPECTED_LOCALES) {
      const msg = getTranslations(locale)[SELECT_MESSAGE_ID];
      expect(msg, `${locale} missing ${SELECT_MESSAGE_ID}`).toContain('{interval, select,');
      for (const arm of ['daily {', 'weekly {', 'monthly {', 'other {']) {
        expect(msg, `${locale} missing select arm "${arm}"`).toContain(arm);
      }
      // Count + attribution placeholders must survive into the select arms.
      for (const ph of ['{used}', '{quota}', '{appName}']) {
        expect(msg, `${locale}/${SELECT_MESSAGE_ID} missing ${ph}`).toContain(ph);
      }
    }
  });

  // Dates arrive formatted by the locale ("1 gen 2027"). Italian names a day
  // with "il giorno", which also spares the "l'1" a bare article would need.
  const ON_A_DATE = '1 gen 2027';
  test.for([
    [
      'Aggiorna la tua carta entro il giorno 1 gen 2027 per mantenere il tuo abbonamento.',
      subscriptionMessages.graceEnds,
      { graceEndDate: ON_A_DATE },
    ],
    [
      "L'abbonamento termina il giorno 1 gen 2027.",
      subscriptionMessages.cancelScheduled,
      { cancelDate: ON_A_DATE },
    ],
    [
      'La prova termina il giorno 1 gen 2027.',
      subscriptionMessages.trialEnds,
      { trialEndDate: ON_A_DATE },
    ],
    [
      'I crediti si rinnovano il giorno 1 gen 2027.',
      creditsMessages.exhaustedRefresh,
      { resetDate: ON_A_DATE },
    ],
    ['Questa app non è al momento disponibile.', appMessages.temporarilyUnavailable, {}],
  ] as const)('in Italian: %s', ([text, message, values]) => {
    const intl = createIntl({ locale: 'it-IT', messages: getTranslations('it-IT') });
    expect(intl.formatMessage(message, values)).toBe(text);
  });

  test('in Swedish, the card deadline names the day with "den"', () => {
    const intl = createIntl({ locale: 'sv-SE', messages: getTranslations('sv-SE') });
    expect(
      intl.formatMessage(subscriptionMessages.graceEnds, { graceEndDate: '1 jan. 2027' }),
    ).toBe('Uppdatera ditt kort senast den 1 jan. 2027 för att behålla din prenumeration.');
  });

  // Canva gives the app a region-tagged locale ("ja-JP"); the SDK's
  // translations are keyed by language, with a region only where Canva has two
  // variants of one language. https://www.canva.dev/docs/apps/localization/
  test.for([
    ['ar-EG', 'ar'],
    ['de-DE', 'de'],
    ['es-ES', 'es'],
    ['es-419', 'es-419'],
    ['fr-FR', 'fr'],
    ['id-ID', 'id'],
    ['it-IT', 'it'],
    ['ja-JP', 'ja'],
    ['ko-KR', 'ko'],
    ['ms-MY', 'ms'],
    ['nl-NL', 'nl'],
    ['pl-PL', 'pl'],
    ['pt-BR', 'pt-BR'],
    ['ro-RO', 'ro'],
    ['sv-SE', 'sv'],
    ['th-TH', 'th'],
    ['tr-TR', 'tr'],
    ['vi-VN', 'vi'],
  ] as const)("Canva's locale %s gets the %s translations", ([canvaLocale, key]) => {
    expect(getTranslations(canvaLocale)).toBe(getTranslations(key));
    expect(Object.keys(getTranslations(canvaLocale)).length).toBeGreaterThan(0);
  });

  // A locale Canva might add later falls back to its language, as Canva itself
  // falls back from fr-CA to fr-FR.
  test.for([
    ['fr-CA', 'fr'],
    ['es-MX', 'es'],
    ['pt-PT', 'pt-BR'],
    ['ja_JP', 'ja'],
    ['JA-jp', 'ja'],
  ] as const)('%s falls back to the %s translations', ([locale, key]) => {
    expect(getTranslations(locale)).toBe(getTranslations(key));
  });

  test.for(['en', 'en-US', 'en-GB'])('getTranslations returns empty object for %s', (locale) => {
    expect(getTranslations(locale)).toEqual({});
  });

  test('getTranslations returns empty object for unknown locale', () => {
    expect(getTranslations('xx-unknown')).toEqual({});
  });
});
