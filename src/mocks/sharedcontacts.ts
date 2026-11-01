import { GraphQLRequestError } from '@/api/graphql';
import type { RemoteSharedContact } from '@/contacts/types';
import type { SharedContact, SharedContactInput, SharedContactsApi } from '@/sharedcontacts/types';

// An in-memory stand-in for SESLogin's shared contacts API, used with
// EXPO_PUBLIC_MOCK_AUTH=1. It follows the same rules as the server (see SESLogin's
// api/README.md "Shared contacts"), and the mock sync server (mocks/contacts.ts) sends
// these contacts the way SESLogin's offline sync does. The mock member isn't a super user
// (as in mocks/units.ts), so the statewide contacts are read only. Numbers and addresses
// are invented. State lasts until the app reloads.

const ME = 'Alex Morgan';
const IS_SUPER = false;

let nextId = 1;
const id = () => `mock-shared-contact-${nextId++}`;

const rows: SharedContact[] = [];

const now = () => Math.floor(Date.now() / 1000);

function check(input: SharedContactInput): SharedContactInput {
  const name = input.name.trim();
  if (!name) throw new GraphQLRequestError('A contact needs a name', 'BAD_REQUEST');
  const phone = input.phone?.trim() || null;
  if (phone && !/^[+(\d][\d ()-]*$/.test(phone)) {
    throw new GraphQLRequestError('A phone number can only have digits, spaces, ( ) - and a leading +', 'BAD_REQUEST');
  }
  const email = input.email?.trim() || null;
  if (email && !/^[^\s@]+@[^\s@.][^\s@]*\.[^\s@]*[^\s@.]$/.test(email)) {
    throw new GraphQLRequestError('Enter an email address like name@example.com', 'BAD_REQUEST');
  }
  return {
    name,
    description: input.description.trim() ? input.description : '',
    phone,
    phoneCanSms: !!phone && input.phoneCanSms,
    email,
  };
}

function seed(locationId: string | null, input: SharedContactInput) {
  rows.push({
    id: id(),
    ...check(input),
    statewide: locationId === null,
    locationId,
    viewerCanEdit: locationId !== null || IS_SUPER,
    version: 1,
    updatedBy: 'Sam Lee',
    updatedAt: now() - 86400 * 3,
  });
}

seed('kiama', {
  name: 'Duty Officer phone',
  description: 'Diverts to whoever is Duty Officer this week.',
  phone: '0400 111 222',
  phoneCanSms: true,
  email: null,
});
seed('kiama', {
  name: 'Unit shed',
  description: 'Landline in the radio room.',
  phone: '(02) 4200 0000',
  phoneCanSms: false,
  email: 'kiama.unit@example.org',
});
seed(null, {
  name: 'State Operations Centre',
  description: 'SOC. For operational matters that need the State Duty Officer.',
  phone: '1800 000 001',
  phoneCanSms: false,
  email: 'soc@example.org',
});
seed(null, {
  name: 'Employee Assistance Program',
  description: 'Free, confidential counselling for members and their families, 24/7.',
  phone: '1800 000 002',
  phoneCanSms: false,
  email: null,
});
seed(null, {
  name: 'Peer Support',
  description: 'Trained members to talk to after a difficult job. Text to ask for a call back.',
  phone: '0400 333 444',
  phoneCanSms: true,
  email: 'peersupport@example.org',
});

const delay = () => new Promise((r) => setTimeout(r, 150));

const byName = (a: SharedContact, b: SharedContact) => a.name.toLowerCase().localeCompare(b.name.toLowerCase());

// Every contact, by name, as the offline sync sends them.
export function mockSyncedSharedContacts(): RemoteSharedContact[] {
  return [...rows].sort(byName).map((r) => ({
    id: r.id,
    ...(r.locationId ? { locationId: r.locationId } : {}),
    name: r.name,
    ...(r.description ? { description: r.description } : {}),
    ...(r.phone ? { phone: r.phone } : {}),
    phoneCanSms: r.phoneCanSms,
    ...(r.email ? { email: r.email } : {}),
    updatedAt: r.updatedAt,
  }));
}

function find(contactId: string): SharedContact {
  const row = rows.find((r) => r.id === contactId);
  if (!row) throw new GraphQLRequestError(`Contact with ID ${contactId} missing`, 'NOT_FOUND');
  return row;
}

function requireEdit(row: SharedContact) {
  if (!row.viewerCanEdit) {
    throw new GraphQLRequestError('Only a super user can change statewide contacts', 'FORBIDDEN');
  }
}

export const mockSharedContactsApi: SharedContactsApi = {
  async canEditState() {
    await delay();
    return IS_SUPER;
  },
  async contact(contactId) {
    await delay();
    return rows.find((r) => r.id === contactId) ?? null;
  },
  async createContact(locationId, input) {
    await delay();
    if (locationId === null && !IS_SUPER) {
      throw new GraphQLRequestError('Only a super user can change statewide contacts', 'FORBIDDEN');
    }
    const row: SharedContact = {
      id: id(),
      ...check(input),
      statewide: locationId === null,
      locationId,
      viewerCanEdit: true,
      version: 1,
      updatedBy: null,
      updatedAt: now(),
    };
    rows.push(row);
    return row;
  },
  async updateContact(contactId, expectedVersion, input) {
    await delay();
    const row = find(contactId);
    requireEdit(row);
    if (row.version !== expectedVersion) {
      throw new GraphQLRequestError('This contact was changed by someone else. Refresh and try again.', 'CONFLICT');
    }
    Object.assign(row, { ...check(input), version: row.version + 1, updatedBy: ME, updatedAt: now() });
    return { ...row };
  },
  async deleteContact(contactId) {
    await delay();
    const row = find(contactId);
    requireEdit(row);
    rows.splice(rows.indexOf(row), 1);
  },
};
