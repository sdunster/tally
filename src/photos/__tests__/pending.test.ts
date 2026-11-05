import { remainingAfterPending, remainingMessage, type PendingUpload } from '../pending';
import { picked } from '../testing/fixtures';

const upload = (status: PendingUpload['status']): PendingUpload => ({
  id: status,
  locationId: 'kiama',
  picked: picked(),
  status,
  progress: 0,
});

describe('remainingAfterPending', () => {
  it('counts photos still on their way, not failed ones', () => {
    expect(remainingAfterPending(10, [upload('queued'), upload('uploading'), upload('saving'), upload('failed')])).toBe(
      7,
    );
  });

  it('never goes below zero, and is unknown until known', () => {
    expect(remainingAfterPending(1, [upload('queued'), upload('queued')])).toBe(0);
    expect(remainingAfterPending(null, [upload('queued')])).toBeNull();
  });
});

describe('remainingMessage', () => {
  it('stays quiet until the limit is near', () => {
    expect(remainingMessage(null)).toBeNull();
    expect(remainingMessage(100)).toBeNull();
    expect(remainingMessage(21)).toBeNull();
  });

  it('says how many are left when low', () => {
    expect(remainingMessage(20)).toBe('This unit can add 20 more photos today');
    expect(remainingMessage(1)).toBe('This unit can add 1 more photo today');
  });

  it('says so at the limit', () => {
    expect(remainingMessage(0)).toBe('This unit has added 100 photos today');
  });
});
