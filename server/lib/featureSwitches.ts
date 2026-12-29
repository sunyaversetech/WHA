import { connectToDb } from "@/lib/db";
import logger from "@/lib/logger";
import { SETTING_DEFAULTS, type SettingKey, type SettingValues } from "@/lib/platform-settings";
import { getSetting } from "./platformSettings";

// Reads of the Platform settings switches (lib/platform-settings.ts) for the
// routes that enforce them. A switch that can't be read is treated as its
// default, so a settings problem never closes the site by itself.

export const REGISTRATIONS_CLOSED_MESSAGE = "New business registrations are paused at the moment. Please try again later.";
export const REVIEWS_CLOSED_MESSAGE = "New reviews are paused at the moment. Please try again later.";

/** One registered setting, or its default when it was never saved or can't be read. */
export async function readSetting<K extends SettingKey>(key: K): Promise<SettingValues[K]> {
  const fallback = SETTING_DEFAULTS[key];
  try {
    await connectToDb();
    const value = await getSetting<SettingValues[K]>(key, fallback);
    // A stored value of the wrong basic type is ignored.
    return typeof value === typeof fallback ? value : fallback;
  } catch (err) {
    logger.error({ err, key }, "Could not read a platform setting; using its default");
    return fallback;
  }
}

export const businessRegistrationsOpen = () => readSetting("registrations.business_open");
export const reviewsOpen = () => readSetting("reviews.open");
