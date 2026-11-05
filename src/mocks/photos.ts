import { GraphQLRequestError } from '@/api/graphql';
import { UploadRateLimitedError } from '@/uploads/errors';
import { compareStream } from '@/photos/time';
import type { Photo, PhotosApi } from '@/photos/types';

import { mockAsset } from './uploads';

// An in-memory stand-in for SESLogin's Photos API, used with EXPO_PUBLIC_MOCK_AUTH=1. It
// follows the same rules as the server (see its api/README.md "Photos"): photos last 30
// days, hiding one leaves it for 7 more but removes it from the stream at once, and a
// unit can add 100 a day. The seeded photos are small generated gradients, so there is
// nothing to download. State lasts until the app reloads.

// A mock contact (see mocks/contacts.ts): Alex Morgan, who the mock sign-in is.
const ME = 'm7';

const DAY = 24 * 60 * 60;
const DAILY_LIMIT = 100;
const now = () => Math.floor(Date.now() / 1000);
const delay = (ms = 200) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Tiny PNGs: a diagonal gradient each.
const IMAGES = [
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAIAAACDRijCAAACoklEQVR4nHXTZ09TUQDG8fNZjAPZZY/SScttSydtaUsXHVD2akvZBIPGGSeiskQQFKQKgiAgW0BRhqLijIsg0ajRxLfmcg+3x0a+wS95/g/4U7Xrd8Xun2V7v5f4fC32/eL0X7cHfSqkvM8PfZsb/io7ci0z+pkt9kla3JKV/tjMfJjKnjNwZnTYVAp/XJ04miy6q5AMymXgV/meH6X7vrn2bzr9NhyBn4uCPxSEvMsLe5MT8TIr6nlGzNN06oqVtmhhLJhY80bOrD5hWsub0AjuqYQjSvGQXDogS+qTKgCEOALW7UEfEcgLEmKhP8Ih8XMG7owOm0Qgd5Jk/VJ5r0TpFqnAptN/w+6BvEYgy1baopmxkMqeN3LuI5BhEiJR3BQn9wg1XQItWC/aGWJiPTB6IGMI5LZU3itWukXq7sSUa3xdB2YA/4PQF81MHGLAIVMIZJCEiFQ3tiCdPH17grGVYwIkZBWH0JYsDAjReyAjHojiljjZLYSQq5ihjZt6Od7cxLKCNQiJW95aF0J03pB+mbxPosQhiZrrCKSZbWlkpl2k28CqjbqCQGb13BmtFySJgPQI1d0CCLmyDbnESK+nZdZRs8HydmYQksIb90Bk/0D42g4E0oBDMs7HZZ2NzTkVnQdIyLQWm9QQEPGQQuoN4UFIC4TY6mmZ56jZZ2JyT0blH48sBHMkRC0YVYmGlRIC0otCMBJibWCmX0AgJyILjoUXHQ5zgGktNqHhj6mEBGQAgXQRkAQCYmlipXlDIgqPhNkPhTprKS4Ae0cgbgTSxjW2xpt3hIQ6DoYUHwgurQ4sB/jxtiB9CKSTgHBMLWxLIwI5jUJCnLWUkpqgsqqAinK/KoBCuiEEZtbMgpA6BHKUgFBcBKTSv7LMt9rlU/MXDZ0LogQFJJYAAAAASUVORK5CYII=',
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAIAAACDRijCAAABvUlEQVR4nH3SB1LCQBiG4T2EkrJpcF27IiqIig2llxBCE6kBEQuCvbdzOJudgOwyucA7zz//B1wzv67ZH+f8l3Ph07n4oSy/KSuvivtF8TzLa4/y+oPsvZd8t9LmQNrqi9s9ceda3L0S9y6F/a5weC4EO/CoDUMt4Jr7RpXFD+fSO6q4X5TVZ9nzJK8/yhv3kvdO2ryV/H1p60bc6YmBK3H3Uti/EA66wmEHHp3B4zYMGTDSBBTkyRZyQUBg2OAjDT5WBxTkwRZyTkD4aIOP1fhEFVCQOxoijCBnBISP17hEhUudAgoysIW0YMjg/0G4ZIVLlTn1BCDIhgXxD1DCDtIkIFy6zKklVisCBPFZkO0blAjg706E1AkImymxWoHV82AMErhGt+zh75qQYwsSxZDqEMKaEDZbYPUck9eB5O+LY5AuggQtSNiCxDEE3zKCMLkck88yRQ1QkM5kSBJDcMKEoITOFLJMKeM4UQEFadtC8C0mpIAgjlLGUU47TlNgCIFBa2Z2kDwBQZVKcrqaABSkgSHcZIhOQFClFp+uxwAFqdlCNAKCKo3oVDMCRnuPWjOzg6gEBFWM8FQr9AdMzVLgOS4zwAAAAABJRU5ErkJggg==',
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAIAAACDRijCAAAB90lEQVR4nGXT51ITUQCG4XNhKiLSewklCWmkV0ISQEDBBjZQsKGCDRVs2BuWAXUcLyd7+uaXs+6QU/YOnvnm/UDZPVn2TpT9JSNYNMIFI5o34qMwlYOZLBxNw7EULCbRRBwdi6HpKDoRRnMj+HQInw3iBT++4COXhsllD1l2g7Jv3AiUjFDBiIwZsbyRzMF0FmYzMJ+GhSQaT6DJOJqKouMRNBvGp0L4TBDPB/B5P744TBa95IqHrAyR64NAQBI2JKNDZmRIAJ9TIOTaELkxQFf7gQLJZWA+JSDTTojPgiwJCL05QG+76Fof0CGlhAzBJ1XIoleD0Dsuut5L7/cAASnakJgOWZAhbnJVgdB7vfRBN9voAgpkKoZmIgIy74QMWpBbAsIedrPHnWyzA+iQuREZYo0qQ1b7NQh70sm22tnzNiAgszYkqENWZEgfvatA2LN29qKVb7cABWJnVoUsOyE9FuSRgPCXrfx1M3/bBHSIndk+xBpVhmx0aRD+ppm/a+QfG4CA2JkteXTIugzpYE8VCP/QyD/Vm1+OAgViZ1aFrDkhbRbklYCYn+vNr3Xm9yNAh9iZ7UOsUWXIdosGMb/VmT9qzb3DQD7ef4hLh2zJkCb+XoGYu7Xmz5rK70NAgdiZVSGbTkiDBdkRkMqvmsqfg5W/B/4BhSDQHzKGCUoAAAAASUVORK5CYII=',
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAIAAACDRijCAAAB+0lEQVR4nGXT+VJSURwH8PMQKSgoKCCboKAoaH831bQvWtx937FMU9NyS9o0aU/bs6mmp2zOhbnnXn5v8Jnvgk7/q8/+rc/8pmonVO0HXf1GT39hpj4xlSNm8j078ZYtv+bKLa70kh/f58eeCcUnQmFPGN0V89tiflPKbUjZB3JmVUazf6iZX1TtJ139Tk9/pac+M5VjpvKBnXzHTrzhyq+40iE3fsCPPeeLT4ViUyg8Fkd3xPyWmHsoZdelzJqcWZHTywqqnVBVP+Qj2w15ASCPCCR9Xx5ZUlJ3FUQgRwCyDyCbkgdJu5CRRSV1R002VIQhxwFIqcWVDgBkS8x1Qe5hSHJBTTpqwtIQDtUPaYfqh2wDyBKBJGx12NSGNA0RyCGA7ADIsuJBEi5kWNeGVD0u6whDWgFIoSkUdgHEDTUAMTAkruhxSY8JBmq3SyBeux5kBUBMAomJ+iBvDDAGIpA9AFkFEEvzIDEXMsgaA7QZrZsIQ5oBSHZDyq4BiBtqAMJhSJQyo7fNyLyF2u0SiG9mHYgDIDyBRG6Z/XNW33ULEcg6gDQARDA8SMSF9N+w+q7Z4Ss28h+vs/dFJbUAIG6oAchNDAlftcOX7dBFB/mPhyG+mXUgEoDMEUjokt17wek55yD/8bohMoDMWx4k5EJ6zzs9ZxunzjT+Ax24hhB0cNjoAAAAAElFTkSuQmCC',
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAIAAACDRijCAAACE0lEQVR4nG3Th1ITUQAF0PedSu+QAEkgCSSBFNLF3ruCBQugBjCgBjSg2d57FFB0bOP4CU42z519m/2Dc+/cC1LH6unj9VybUWg35jv0U536mW7tfI92sVe70qde61dvDCi3B5W7Q/LisPxgRFrySE+80vKYuDouvvAJa37hZYDfnOBBts3ItxvFDv1kp366Sz/XrV3o0S71qlf71Ov9yq1B5c6QsjAs3x+RH3qkx17p6ai4MiY+HxdLPmHdL5QD/NYk/ybIAQjp0s9CiOqA3LMgow3IMxTyepKvBLmdEAfskMtNyACELLpAhJJP2PAL5QkI2Q5x78Ls7hQLHJCbKOSRF4Gst0CqYXZvmq1FGAAhZhYTIjsgqxYk0IC8QiEfplkswhBRBtghC02IB0JWXCBcJci9DXHVKQjBowwVo5kZGjggSyhkzY9AdlogdIxmZ2khTgEIMbOYENEB2bIg4QbkPQrhZ2kxTskJCtghy02ID0I2XSAMFmHIKEPPQIiUoNQkqadI4ICUUMh2CIEQLRAtSRpz5Kc0ASDk/8w2zFLtkD0LEmtAOBTycY7cTxOHGQLYIeUmJAghuy4QSoxTSoLSUhBykCG+ZPGvORw4IBUUgkcRiNwCOcri3/L4jwIG7MczIawDwlqQZANSRyHf8/jPAva7iAE7pNqERCCEcYEQ+2nic4Y4ykHIryL250Tt73ztH3AM/R+vQ+bZAAAAAElFTkSuQmCC',
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAIAAACDRijCAAACIUlEQVR4nGXT51JTURSG4X055PSW05JxbKPYOzZQsQGKqIAgKmBBBexiL+jYxvFKkA6hhEAIhABJKAFC01/Ozilm73MHz/fOWuDvL++fn97V756Vr57lz/pSo578oC281eZfa3Mv1MRzdfapMvNImX4gT9XJ8XvuWI07ess9US2NV0qRa+LYVTF8RRgtEcDqD8/KN8/yF33pk774UU++0xbeaPOv1LkGNfFMmXmsTD9Upurl+H05dtcdve2evClNVEnj16VIhThWLoZLhZFiIXSRBwZksVFPvjcgKg6pNSGTBuQGAhm5JISK+OFCHiCQlxAya0PqnBARQsrEUQsyfIEPnuOG8jmAQ54gkOgdFFKOQ4IF3GAeFzjNAgOSaEhtgRAZh1SakLABuYxABs9wgVPsQC4LEEg9hMRsSJUTwkPIeX7IggycZP3Hmf4cBuCQGgQCo6ZDCnGI/xjTl830HqaBAYnXprZAiIRDik1I0ICcRSB9R5jeQ3RPFg0QSDWERGxIiRPCQsgJtt+C9Bykffup7r0UwCEVCARGTYfk4hDfPqprD9W5kwQG5P+9lwk4JM+E+A3IUQTStYvq3EF2bCMBAimFkJANyXdCaAg5QHdbkI7tZPsWom0zAXBIEQKBUdMhWTikPZNo3US0bHCB9MdLQTgckm1CfAZkNwJp3Ui0rHc1r3UBBFIAIQEbkuOEkBCylWyzIM3rXL/XZDR5M/4BuRNJH6L6PlQAAAAASUVORK5CYII=',
];

let nextId = 1;
const rows: Photo[] = [];
const hidden = new Set<string>();
// Photos added today, by unit and local date.
const addedToday = new Map<string, number>();

const today = () => new Date().toDateString();

function seed(
  locationId: string,
  hoursAgo: number,
  by: string,
  opts: { image: number; w: number; h: number; takenHoursAgo?: number | null; age?: number },
) {
  const id = `mock-photo-${nextId++}`;
  const createdAt = now() - hoursAgo * 3600;
  const takenAt = opts.takenHoursAgo === null ? null : now() - (opts.takenHoursAgo ?? hoursAgo + 1) * 3600;
  const uri = IMAGES[opts.image % IMAGES.length];
  rows.push({
    id,
    locationId,
    asset: {
      id: `mock-asset-seed-${id}`,
      kind: 'image',
      contentType: 'image/jpeg',
      byteSize: 2_000_000,
      width: opts.w,
      height: opts.h,
      takenAt,
      createdAt,
      createdBy: by,
      ready: true,
      thumbUrl: uri,
      displayUrl: uri,
      fullUrl: uri,
    },
    takenAt,
    sortTime: takenAt ?? createdAt,
    createdAt,
    createdBy: by,
    expiresAt: createdAt + 30 * DAY,
  });
}

// A few days of a unit's photos, landscape and portrait.
seed('kiama', 1, 'm1', { image: 0, w: 4032, h: 3024 });
seed('kiama', 2, 'm1', { image: 1, w: 3024, h: 4032 });
seed('kiama', 3, ME, { image: 2, w: 4032, h: 3024, takenHoursAgo: null });
seed('kiama', 6, 'm2', { image: 3, w: 4032, h: 3024 });
seed('kiama', 28, 'm3', { image: 4, w: 3024, h: 4032 });
seed('kiama', 30, 'm3', { image: 5, w: 4032, h: 3024 });
seed('kiama', 31, 'm2', { image: 0, w: 4032, h: 3024 });
seed('kiama', 26 * 24, 'm1', { image: 1, w: 4032, h: 3024 });
seed('kiama', 27 * 24, 'm4', { image: 2, w: 3024, h: 4032 });
seed('kiama', 29 * 24 + 6, 'm4', { image: 3, w: 4032, h: 3024 });
seed('ku-ring-gai', 4, 'm5', { image: 4, w: 4032, h: 3024 });
seed('ku-ring-gai', 5, 'm5', { image: 5, w: 3024, h: 4032 });

function visible(locationId: string): Photo[] {
  return rows
    .filter((p) => p.locationId === locationId && !hidden.has(p.id) && p.expiresAt > now())
    .sort(compareStream);
}

function remaining(locationId: string): number {
  return Math.max(0, DAILY_LIMIT - (addedToday.get(`${locationId}|${today()}`) ?? 0));
}

export const mockPhotosApi: PhotosApi = {
  async stream(locationId, first, after) {
    await delay();
    const all = visible(locationId);
    // The cursor is simply how many have been sent.
    const start = after ? Number(after) : 0;
    const nodes = all.slice(start, start + first);
    const end = start + nodes.length;
    return {
      nodes,
      endCursor: end < all.length ? String(end) : null,
      hasNextPage: end < all.length,
      uploadsRemainingToday: remaining(locationId),
    };
  },

  async createPhoto(locationId, assetId) {
    await delay();
    const asset = mockAsset(assetId);
    if (!asset || !asset.ready) throw new GraphQLRequestError('That upload isn’t ready', 'BAD_REQUEST');
    if (remaining(locationId) <= 0) {
      throw new UploadRateLimitedError('This unit has added 100 photos today. Try again tomorrow.');
    }
    const key = `${locationId}|${today()}`;
    addedToday.set(key, (addedToday.get(key) ?? 0) + 1);
    const createdAt = now();
    const photo: Photo = {
      id: `mock-photo-${nextId++}`,
      locationId,
      asset,
      takenAt: asset.takenAt,
      sortTime: asset.takenAt ?? createdAt,
      createdAt,
      createdBy: ME,
      expiresAt: createdAt + 30 * DAY,
    };
    rows.push(photo);
    return photo;
  },

  async hidePhoto(id) {
    await delay();
    const photo = rows.find((p) => p.id === id);
    if (!photo || hidden.has(id)) throw new GraphQLRequestError('Photo not found', 'NOT_FOUND');
    hidden.add(id);
    // Deleted 7 days from now, or when it would have expired anyway.
    return { ...photo, expiresAt: Math.min(photo.expiresAt, now() + 7 * DAY) };
  },
};

// A seeded or added photo's asset, so the mock tasks, equipment and pins can attach it.
export function mockStreamAsset(id: string) {
  return rows.find((p) => p.asset.id === id)?.asset;
}
