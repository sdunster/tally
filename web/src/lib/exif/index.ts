// Telling photo formats apart and reading when a photo was taken. `exifReader`, `exifTime`
// and `sniff` are copied unchanged from the app (app/src/uploads), which has their tests.
// Change them there, then copy them here. `bytes` and `types` are the web's own.
export { blobSource } from "./bytes";
export { readExif } from "./exifReader";
export { takenAtFromExif } from "./exifTime";
export { sniffFormat, SNIFF_BYTES } from "./sniff";
export type { PhotoFormat } from "./sniff";
