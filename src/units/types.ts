export type Unit = { id: string; name: string };

export type UnitsApi = {
  // Every unit the user can access, by name, the linked member's own unit if there is
  // one, and whether the user is a super user (who can access every unit).
  units(): Promise<{ units: Unit[]; primaryUnitId: string | null; isSuper: boolean }>;
};
