// Console sections from the 2026 design that have no backend yet. Each page
// shows the design's layout (tabs, columns, tiles) with no data, what the
// section will do, and exactly what backend it needs. Nothing here is data.

export type PlannedTab = { label: string; columns: string[] };

export type PlannedSpec = {
  title: string;
  sub: string;
  tabs: PlannedTab[];
  tiles?: string[];
  will: string[];
  needs: string[];
  superOnly?: boolean;
};

export const PLANNED: Record<string, PlannedSpec> = {};
