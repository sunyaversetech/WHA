// Business websites: the pieces every template file is written with.
import { DARK, LIGHT, DEFAULT_THEME, type SiteTheme } from "./theme";
import { newSection, type Section, type SectionStyle, type SectionType } from "./sections";
import { DEFAULT_HEADER, type SiteHeader } from "./doc";
import type { FamilyKey } from "./templates";

export type Template = {
  id: string;
  name: string;
  family: FamilyKey;
  description: string;
  /** Premium templates use the richer layouts. Everything else is standard. */
  tier?: "premium";
  theme: SiteTheme;
  header: SiteHeader;
  sections: () => Section[];
};

export type S = [type: SectionType, variant: string, props?: Record<string, unknown>, style?: Partial<SectionStyle>];
export const build = (list: S[]) => () => list.map(([type, variant, props, style]) => newSection(type, variant, props, style));

export const theme = (t: Partial<Omit<SiteTheme, "colors">> & { colors?: Partial<SiteTheme["colors"]> }): SiteTheme => {
  const mode = t.mode ?? "light";
  return { ...DEFAULT_THEME, ...t, mode, colors: { ...(mode === "dark" ? DARK : LIGHT), ...t.colors } };
};
export const header = (h: Partial<SiteHeader> = {}): SiteHeader => ({ ...DEFAULT_HEADER, ...h });

export const alt: Partial<SectionStyle> = { background: "alt" };
export const accentBg: Partial<SectionStyle> = { background: "accent", align: "center" };
export const center: Partial<SectionStyle> = { align: "center" };
