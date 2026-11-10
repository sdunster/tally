import { assigneeLabel, sameIds } from '../assignees';

const sam = { id: 'm1', firstName: 'Sam', lastName: 'Lee' };
const kim = { id: 'm2', firstName: 'Kim', lastName: 'Ng' };
const me = { id: 'me', firstName: 'Alex', lastName: 'Morgan' };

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
});

describe('sameIds', () => {
  it('ignores order', () => {
    expect(sameIds(['a', 'b'], ['b', 'a'])).toBe(true);
    expect(sameIds(['a'], ['a', 'b'])).toBe(false);
  });
});
