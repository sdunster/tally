export type Unit = { id: string; name: string };

export type UnitsApi = {
  // Every unit the user can access, by name, and the linked member's own unit if there is one.
  units(): Promise<{ units: Unit[]; homeUnitId: string | null }>;
};
