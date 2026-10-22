export type Contact = {
  id: string;
  name: string;
  role: string;
  unit: string;
  phone: string;
  email: string;
};

const raw: [string, string, string][] = [
  ['Priya Shah', 'Unit Commander', '0412 345 678'],
  ['Sam Whitfield', 'Deputy Unit Commander', '0423 456 789'],
  ['Jordan Lee', 'Operations Officer', '0434 567 890'],
  ['Mel Carter', 'Training Officer', '0445 678 901'],
  ['Chris Nguyen', 'Community Engagement', '0456 789 012'],
  ['Taylor Brooks', 'Equipment Officer', '0467 890 123'],
  ['Alex Morgan', 'Team Leader', '0478 901 234'],
  ['Riley O’Connor', 'Member', '0489 012 345'],
  ['Hannah Kim', 'Member', '0401 234 567'],
  ['Ben Thompson', 'Vertical Rescue Lead', '0402 345 678'],
  ['Aisha Rahman', 'Member', '0403 456 789'],
  ['Daniel Rossi', 'Logistics Officer', '0404 567 890'],
  ['Emma Walsh', 'Peer Support', '0405 678 901'],
  ['Farid Haddad', 'Member', '0406 789 012'],
  ['Grace Liu', 'Probationary Member', '0407 890 123'],
  ['Isaac Turner', 'Chainsaw Assessor', '0408 901 234'],
  ['Kate Murphy', 'Member', '0409 012 345'],
  ['Liam Patel', 'Storm Team Leader', '0410 123 456'],
  ['Nina Kowalski', 'Admin Officer', '0411 234 567'],
  ['Oscar Bennett', 'Member', '0413 456 789'],
  ['Zara Ahmed', 'Flood Rescue Operator', '0414 567 890'],
];

export const contacts: Contact[] = raw
  .map(([name, role, phone], i) => ({
    id: `c${i + 1}`,
    name,
    role,
    unit: 'Hornsby Unit',
    phone,
    email: `${name.toLowerCase().replace(/[^a-z ]/g, '').replace(/ /g, '.')}@example.ses.nsw.gov.au`,
  }))
  .sort((a, b) => a.name.localeCompare(b.name));
