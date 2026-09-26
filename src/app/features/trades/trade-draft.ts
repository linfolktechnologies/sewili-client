/**
 * Step two of the trades signup, held across registration and email
 * verification so nothing is typed twice.
 *
 * Why a stash at all. Uploading a certificate needs an authenticated request,
 * so documents cannot be collected before the account exists - which puts a
 * hard boundary in the middle of the form. Everything that can be asked before
 * registration is asked on the signup page; this carries it over the gap to the
 * profile form, where the uploads happen.
 *
 * sessionStorage, not localStorage: it holds a telephone number and a date of
 * birth, and it should not outlive the tab. It is cleared the moment the
 * profile form reads it.
 *
 * Best effort, always. It throws in a private window, can be blocked outright,
 * and is simply absent when somebody verifies their email on a different
 * device. Every reader treats a miss as "they will fill it in", never as an
 * error, and nothing downstream trusts it as a source of truth - the server
 * validates the same fields whatever arrives.
 */
export const TRADE_DRAFT_KEY = 'sewili.trades.signup.draft';

export interface TradeSignupDraft {
  trades: number[];
  dateOfBirth: string;
  phone: string;
  currentOccupation: string;
  baseCity: string;
  yearsExperience: number | null;
  headline: string;
}

/** Reads the draft and clears it. Null when there is nothing, or nothing usable. */
export function takeTradeSignupDraft(): TradeSignupDraft | null {
  if (typeof sessionStorage === 'undefined') {
    return null;
  }

  try {
    const raw = sessionStorage.getItem(TRADE_DRAFT_KEY);

    if (!raw) {
      return null;
    }

    // Read once. Leaving it behind would re-apply these answers over a later
    // edit, quietly undoing whatever they changed.
    sessionStorage.removeItem(TRADE_DRAFT_KEY);

    const parsed = JSON.parse(raw) as TradeSignupDraft;

    return Array.isArray(parsed?.trades) ? parsed : null;
  } catch {
    return null;
  }
}
