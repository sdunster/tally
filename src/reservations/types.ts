import type { EquipmentStatus, EquipmentType } from '@/equipment/types';

// Mirrors SESLogin's equipment reservation GraphQL types. Timestamps are Unix seconds.

export type ReservationLocation = { id: string; name: string };

// A piece of the unit's equipment, as far as reservations need it.
export type ReservableEquipment = {
  id: string;
  type: EquipmentType | (string & {});
  name: string;
  status: EquipmentStatus;
};

// A member a reservation is for. `id` is their SESLogin person ID, which is also their
// contact ID.
export type ReservationMember = { id: string; firstName: string; lastName: string };

export type Reservation = {
  id: string;
  locationId: string;
  startTime: number;
  // Always after startTime.
  endTime: number;
  // Every piece reserved, including any deleted since.
  equipmentIds: string[];
  // The live pieces, by name; can be empty if they've all been deleted.
  equipment: ReservableEquipment[];
  // Who it's for, to show: the free text, or the members' names, comma-separated.
  reservedFor: string;
  // The members it's for, deleted ones included; empty when it's for free text.
  reservedForMemberIds: string[];
  // The members it's for who still exist, by name.
  reservedForMembers: ReservationMember[];
  // Free text naming who it's for; null when it's for members.
  reservedForText: string | null;
  // Whether you're one of the members it's for.
  reservedForViewer: boolean;
  // Plain text; empty when there is none.
  description: string;
  version: number;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: number;
  updatedAt: number;
};

// Just enough of another reservation to warn about it.
export type ReservationConflict = Pick<Reservation, 'id' | 'startTime' | 'endTime' | 'reservedFor'> & {
  equipment: Pick<ReservableEquipment, 'id' | 'name'>[];
};

export type ReservationInput = {
  equipmentIds: string[];
  startTime: number;
  endTime: number;
  // Who it's for: members, else free text, else (both blank) you. Both left out of an
  // update, it stays as it was, so editing someone else's reservation doesn't make it
  // yours.
  reservedFor?: string;
  reservedForMemberIds?: string[];
  description: string;
};

// Whether a reservation is for you and nobody else, so it can just say "you".
export function forYouAlone(r: Pick<Reservation, 'reservedForViewer' | 'reservedForMemberIds'>): boolean {
  return r.reservedForViewer && r.reservedForMemberIds.length === 1;
}

export type ReservationsApi = {
  // Those still to finish (upcoming or under way), by start time.
  // Reservations ending after `endingAfter` (Unix seconds; the server defaults to now).
  list(locationId: string, endingAfter?: number): Promise<Reservation[]>;
  // The unit's equipment that can be reserved, by name.
  equipment(locationId: string): Promise<ReservableEquipment[]>;
  get(id: string): Promise<Reservation | null>;
  // What a reservation with these details would overlap, leaving out `excludeId` (the one
  // being edited). Overlaps are allowed; this is only to warn.
  conflicts(
    locationId: string,
    equipmentIds: string[],
    startTime: number,
    endTime: number,
    excludeId?: string,
  ): Promise<ReservationConflict[]>;
  create(locationId: string, input: ReservationInput): Promise<Reservation>;
  update(id: string, expectedVersion: number, input: ReservationInput): Promise<Reservation>;
  remove(id: string): Promise<void>;
};
