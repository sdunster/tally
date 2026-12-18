// What's stowed on a unit's vehicles. Mirrors the API's StowedItem. Read only: the lists are
// imported on the server.

export type StowedPlace = {
  // As the vehicle labels it: "Locker 6", "Cabin". Null when it isn't recorded.
  locker: string | null;
  // The shelf, or the box or bag inside the locker.
  shelf: string | null;
  // Null when it isn't known.
  quantity: number | null;
};

export type StowedItem = {
  id: string;
  locationId: string;
  // The equipment it's on, which may have been deleted.
  vehicleId: string;
  name: string;
  // What kind of gear it is, as the vehicle's list words it; empty for none.
  category: string;
  notes: string;
  // Empty when where it is isn't recorded.
  places: StowedPlace[];
  // Its own entry in the equipment register, if the unit tracks it. That may have been
  // deleted too.
  equipmentId: string | null;
  version: number;
  createdAt: number;
  updatedAt: number;
};

export type Vehicle = { id: string; name: string };

// Where a piece of equipment is stowed.
export type Stowed = { item: StowedItem; vehicle: Vehicle };
