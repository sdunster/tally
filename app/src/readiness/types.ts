import type { OperationResult } from '@/api/graphql';

export type ReadinessClassSummary = OperationResult<'TallyReadinessClasses'>['readinessClasses'][number];
export type ReadinessClass = NonNullable<OperationResult<'TallyReadinessClass'>['readinessClass']>;
export type ReadinessCheck = NonNullable<OperationResult<'TallyReadinessCheck'>['readinessCheck']>;
export type ReadinessStep = ReadinessCheck['steps'][number];
export type StepMedia = ReadinessStep['media'][number];

export type FuelLevel = 'FULL' | 'THREE_QUARTERS' | 'HALF' | 'QUARTER';

export type Position = { latitude: number; longitude: number; accuracy: number | null };

// What someone answered at a step: the one field for its question's kind (a location may
// have both of its own).
export type Answer = {
  fuelLevel?: FuelLevel;
  locationText?: string;
  position?: Position;
  passengers?: string[];
  yes?: boolean;
};

// A photo or video of a problem, ready to upload. `assetId` is set once it's uploaded.
export type ProblemMedia = {
  key: string;
  uri: string;
  isVideo: boolean;
  contentType: string;
  byteSize: number;
  filename: string;
  width: number;
  height: number;
  assetId?: string;
};

export type Problem = { description: string; media: ProblemMedia[] };

// A check being done. Kept on the phone until it's submitted.
export type Draft = {
  // Made up once per run, so that sending it twice submits it once.
  key: string;
  instanceId: string;
  classId: string;
  className: string;
  equipmentIdentifier: string;
  // As it was when they started; the submission names this version.
  check: ReadinessCheck;
  // The step showing; the number of steps for the summary.
  at: number;
  answers: Record<string, Answer>;
  problems: Record<string, Problem>;
  staysOnline: boolean | null;
};

export type ReadinessApi = {
  // The instance the user is in, and its types of equipment.
  classes(): Promise<ReadinessClassSummary[]>;
  // Null if it's gone, or isn't the user's to see.
  readinessClass(id: string): Promise<ReadinessClass | null>;
  check(id: string): Promise<ReadinessCheck | null>;
  // Uploads a photo or video, returning its asset's ID.
  upload(instanceId: string, media: ProblemMedia, onProgress: (fraction: number) => void): Promise<string>;
  submit(draft: Draft): Promise<void>;
};
