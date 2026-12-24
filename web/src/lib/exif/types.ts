// The parts of app/src/uploads/types.ts that the copied files need.

export type PhotoMimeType = "image/jpeg" | "image/heic" | "image/webp";

/** The EXIF values we use. Dates are "YYYY:MM:DD HH:MM:SS". */
export type RawExif = {
  dateTimeOriginal?: string;
  dateTimeDigitized?: string;
  dateTime?: string;
  /** "+10:00" style. */
  offsetTime?: string;
  offsetTimeOriginal?: string;
  offsetTimeDigitized?: string;
  make?: string;
  model?: string;
};
