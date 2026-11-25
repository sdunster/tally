import { contactParty, memberParty, textParty } from '@/parties/logic';

import { assigneeLabel } from '../assignees';

const sam = memberParty('m1', 'Sam Lee');
const kim = memberParty('m2', 'Kim Ng');
const me = memberParty('me', 'Alex Morgan');

describe('assigneeLabel', () => {
  it('is null for a task nobody is assigned', () => {
    expect(assigneeLabel({ assignees: [], assignedToViewer: false }, 'me')).toBeNull();
  });
  it('puts you first and names up to two people', () => {
    expect(assigneeLabel({ assignees: [me], assignedToViewer: true }, 'me')).toBe('You');
    expect(assigneeLabel({ assignees: [me, sam], assignedToViewer: true }, 'me')).toBe('You, Sam Lee');
    expect(assigneeLabel({ assignees: [sam, kim], assignedToViewer: false }, 'me')).toBe('Sam Lee, Kim Ng');
  });
  it('counts the rest past two', () => {
    expect(assigneeLabel({ assignees: [kim, me, sam], assignedToViewer: true }, 'me')).toBe('You +2');
  });
  it('names contacts and free text like members', () => {
    const council = textParty('Council')!;
    expect(assigneeLabel({ assignees: [contactParty('c1', 'SOC'), council], assignedToViewer: false }, 'me')).toBe(
      'SOC, Council',
    );
  });
});
