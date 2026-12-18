import type { Checklist } from '@/checklists/types';
import { phoneForms, squash } from '@/contacts/text';
import type { Document, DocumentFolder } from '@/documents/types';
import { statusLabel, typeInfo, type Equipment } from '@/equipment/types';
import { pinTypeInfo, type MapLayer, type MapPin } from '@/map/types';
import { toPlainText } from '@/notes/markdown/plainText';
import type { StoredRecord, SyncType } from '@/offline/types';
import type { OnCallRole } from '@/oncall/types';
import type { SharedContact } from '@/sharedcontacts/types';
import type { StowedItem } from '@/stowage/types';

// What Search finds a record by, as people wrote it: the index ignores case and accents by
// itself. `keywords` matches but isn't shown; `body` is shown as an excerpt.
export type SearchText = { title: string; keywords: string; body: string };

type Part = string | null | undefined;
type Parts = { title: Part; keywords?: Part[]; body?: Part[] };

// The names' words that a search could spell without their punctuation or accents:
// "O’Connor" → "oconnor", "T-12" → "t12".
function squashed(names: Part[]): string[] {
  return names
    .flatMap((name) => (name ?? '').split(/\s+/))
    .filter((word) => squash(word) !== word.toLowerCase())
    .map(squash);
}

// A stored record may have been written by an older version of the app, so any of its
// fields can be missing. This also runs while migrating, where an error would stop the app
// from opening.
function parts<T>(read: (record: Partial<T>) => Parts): (data: unknown) => Parts {
  return (data) => read(data as Partial<T>);
}

// Each type's text, or null for one that Search finds another way. Changing what's here
// needs a migration that calls `rebuildSearchIndex`, for the records already stored.
const TEXT: Record<SyncType, ((data: unknown) => Parts) | null> = {
  // One record per unit: the contacts table has each person once, with its own index.
  MEMBER: null,
  SHARED_CONTACT: parts<SharedContact>((c) => ({
    title: c.name,
    keywords: [...phoneForms(c.phone ?? ''), c.email],
    body: [c.description],
  })),
  EQUIPMENT: parts<Equipment>((e) => ({
    title: e.name,
    keywords: [e.type && typeInfo(e.type).label, e.status && statusLabel(e.status)],
    body: [e.description],
  })),
  DOCUMENT: parts<Document>((d) => ({
    title: d.title,
    keywords: [d.file?.fileName],
    body: [toPlainText(d.content ?? '')],
  })),
  DOCUMENT_FOLDER: parts<DocumentFolder>((f) => ({ title: f.name })),
  CHECKLIST: parts<Checklist>((c) => ({ title: c.name, body: [c.description, ...(c.items ?? [])] })),
  ON_CALL_ROLE: parts<OnCallRole>((r) => {
    const people = [r.primary, ...(r.secondaries ?? [])].map((p) => p?.name);
    return {
      title: r.name,
      keywords: [...phoneForms(r.phone ?? ''), ...people, ...squashed(people)],
      body: [r.description],
    };
  }),
  MAP_PIN: parts<MapPin>((p) => ({
    title: p.title,
    keywords: [pinTypeInfo(p.type ?? null)?.label, p.address, p.layer?.name, ...squashed([p.layer?.name])],
    body: [p.note],
  })),
  MAP_LAYER: parts<MapLayer>((l) => ({ title: l.name })),
  STOWED_ITEM: parts<StowedItem>((s) => ({
    title: s.name,
    keywords: [s.category, ...(s.places ?? []).flatMap((p) => [p.locker, p.shelf])],
    body: [s.notes],
  })),
};

export function searchText({ type, data }: Pick<StoredRecord, 'type' | 'data'>): SearchText | null {
  const found = TEXT[type]?.(data);
  if (!found) return null;
  const join = (list: Part[], separator: string) => list.filter(Boolean).join(separator);
  return {
    title: found.title ?? '',
    keywords: join([...(found.keywords ?? []), ...squashed([found.title])], ' '),
    body: join(found.body ?? [], '\n'),
  };
}
