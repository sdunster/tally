import { render, screen } from '@testing-library/react-native';

import { light } from '@/theme/colors';

import { SharedContactRow } from '../components/SharedContactRow';
import { contactsMatching, fromSynced, type SharedContact } from '../types';

// The icon font isn't in Jest's asset registry; the icons don't matter here.
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

const contact = (overrides: Partial<SharedContact> = {}): SharedContact => ({
  id: 'c1',
  name: 'Duty Officer phone',
  description: 'Diverts to whoever is on.',
  phone: '0400 111 222',
  phoneCanSms: true,
  email: null,
  statewide: false,
  locationId: 'kiama',
  viewerCanEdit: true,
  version: 1,
  updatedBy: null,
  updatedAt: 0,
  ...overrides,
});

describe('fromSynced', () => {
  it('fills in what the sync leaves out', () => {
    expect(fromSynced({ id: 'soc', name: 'SOC', phoneCanSms: false, updatedAt: 5 }, false)).toEqual({
      id: 'soc',
      name: 'SOC',
      description: '',
      phone: null,
      phoneCanSms: false,
      email: null,
      statewide: true,
      locationId: null,
      viewerCanEdit: false,
      updatedAt: 5,
    });
  });

  it('lets anyone edit a unit’s contacts but only a super user statewide ones', () => {
    const unit = { id: 'do', locationId: 'kiama', name: 'DO', phoneCanSms: true, phone: '0400 111 222', updatedAt: 1 };
    const state = { id: 'eap', name: 'EAP', phoneCanSms: false, updatedAt: 1 };
    expect(fromSynced(unit, false).viewerCanEdit).toBe(true);
    expect(fromSynced(unit, false).statewide).toBe(false);
    expect(fromSynced(state, false).viewerCanEdit).toBe(false);
    expect(fromSynced(state, true).viewerCanEdit).toBe(true);
  });
});

describe('contactsMatching', () => {
  const contacts = [
    contact({ id: 'do', name: 'Duty Officer phone', description: '' }),
    contact({ id: 'eap', name: 'Employee Assistance Program', description: 'Confidential counselling, 24/7' }),
  ];

  it('keeps everything for an empty search', () => {
    expect(contactsMatching(contacts, '  ')).toEqual(contacts);
    expect(contactsMatching(null, '')).toEqual([]);
  });

  it('matches every word against the name and description, ignoring case', () => {
    expect(contactsMatching(contacts, 'duty').map((c) => c.id)).toEqual(['do']);
    expect(contactsMatching(contacts, 'COUNSELLING employee').map((c) => c.id)).toEqual(['eap']);
    expect(contactsMatching(contacts, 'duty counselling')).toEqual([]);
  });
});

describe('<SharedContactRow />', () => {
  it('offers to text a number that takes messages', async () => {
    await render(<SharedContactRow contact={contact()} c={light} />);
    expect(screen.getByLabelText('Call Duty Officer phone')).toBeTruthy();
    expect(screen.getByLabelText('Message Duty Officer phone')).toBeTruthy();
    expect(screen.queryByLabelText('Email Duty Officer phone')).toBeNull();
  });

  it('only offers to call a landline', async () => {
    await render(<SharedContactRow contact={contact({ phoneCanSms: false, email: 'shed@example.org' })} c={light} />);
    expect(screen.getByLabelText('Call Duty Officer phone')).toBeTruthy();
    expect(screen.queryByLabelText('Message Duty Officer phone')).toBeNull();
    expect(screen.getByLabelText('Email Duty Officer phone')).toBeTruthy();
    expect(screen.getByText('0400 111 222  ·  shed@example.org')).toBeTruthy();
  });
});
