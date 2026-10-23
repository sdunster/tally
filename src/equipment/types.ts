import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';

// Mirrors SESLogin's Equipment GraphQL types. Timestamps are Unix seconds.

export type EquipmentLocation = { id: string; name: string };

// SESLogin will add more types, so a value Tally doesn't know yet is still a string.
export type EquipmentType = 'VEHICLE' | 'TRAILER' | 'VESSEL' | 'RADIO' | 'DEVICE' | 'BAG' | 'BOX' | 'TOOL';

export type EquipmentStatus = 'IN_SERVICE' | 'OUT_OF_SERVICE' | 'MISSING' | 'BORROWED';

export type EquipmentLogEntry = {
  id: string;
  // A status change (with no previousStatus when the equipment was added), or a check.
  kind: 'STATUS_CHANGE' | 'CHECK';
  previousStatus: EquipmentStatus | null;
  // The status after a change, or the status it was in when checked.
  status: EquipmentStatus;
  comment: string;
  createdAt: number;
  createdBy: string | null;
};

export type Equipment = {
  id: string;
  type: EquipmentType | (string & {});
  name: string;
  // Plain text; empty when there is none.
  description: string;
  status: EquipmentStatus;
  statusChangedAt: number;
  lastCheckedAt: number | null;
  locationId: string;
  version: number;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: number;
  updatedAt: number;
};

// One piece of equipment with its log, newest first, as the detail screen shows it.
export type EquipmentWithLog = Equipment & { log: EquipmentLogEntry[] };

// The editable fields. The status is changed through the log instead.
export type EquipmentInput = {
  type: EquipmentType;
  name: string;
  description: string;
};

export type EquipmentApi = {
  locations(): Promise<EquipmentLocation[]>;
  // By name.
  list(locationId: string): Promise<Equipment[]>;
  get(id: string): Promise<EquipmentWithLog | null>;
  // Added in `status`, logged with an optional comment.
  create(locationId: string, input: EquipmentInput, status: EquipmentStatus, comment: string): Promise<Equipment>;
  update(id: string, expectedVersion: number, input: EquipmentInput): Promise<Equipment>;
  remove(id: string): Promise<void>;
  // The comment is required: it says why.
  changeStatus(id: string, status: EquipmentStatus, comment: string): Promise<EquipmentWithLog>;
  // Log a check; the status is unchanged and the comment is optional.
  check(id: string, comment: string): Promise<EquipmentWithLog>;
};

type IconName = ComponentProps<typeof Ionicons>['name'];

export const EQUIPMENT_TYPES: { value: EquipmentType; label: string; icon: IconName }[] = [
  { value: 'VEHICLE', label: 'Vehicle', icon: 'car' },
  { value: 'TRAILER', label: 'Trailer', icon: 'car-outline' },
  { value: 'VESSEL', label: 'Vessel', icon: 'boat' },
  { value: 'RADIO', label: 'Radio', icon: 'radio' },
  { value: 'DEVICE', label: 'Device', icon: 'phone-portrait' },
  { value: 'BAG', label: 'Bag', icon: 'bag-handle' },
  { value: 'BOX', label: 'Box', icon: 'cube' },
  { value: 'TOOL', label: 'Tool', icon: 'hammer' },
];

export const EQUIPMENT_STATUSES: { value: EquipmentStatus; label: string }[] = [
  { value: 'IN_SERVICE', label: 'In service' },
  { value: 'OUT_OF_SERVICE', label: 'Out of service' },
  { value: 'MISSING', label: 'Missing' },
  { value: 'BORROWED', label: 'Borrowed' },
];

// A type's label and icon, falling back for a type this build doesn't know yet.
export function typeInfo(type: string): { label: string; icon: IconName } {
  const known = EQUIPMENT_TYPES.find((t) => t.value === type);
  if (known) return known;
  const words = type.toLowerCase().replace(/_/g, ' ');
  return { label: words.charAt(0).toUpperCase() + words.slice(1), icon: 'construct' };
}

export function statusLabel(status: EquipmentStatus): string {
  return EQUIPMENT_STATUSES.find((s) => s.value === status)?.label ?? status;
}
