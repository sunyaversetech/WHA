import { LEGAL_BUILT_IN_DATE, isRealDate, longDate, type LegalDocKey } from "@/lib/platform-settings";
import { readSetting } from "./featureSwitches";

/**
 * The "Effective date" line of a legal page, e.g. "5 August 2026": the date
 * of the version published in Platform settings → Legal, or the date written
 * in the page's code when none was published or it can't be read.
 */
export async function legalEffectiveDate(key: LegalDocKey): Promise<string> {
  const doc = await readSetting(key);
  const date = typeof doc?.effective_date === "string" && isRealDate(doc.effective_date) ? doc.effective_date : LEGAL_BUILT_IN_DATE[key];
  return longDate(date);
}
