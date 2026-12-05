import { useState } from 'react';
import { Alert } from 'react-native';

import { showError } from '@/tasks/confirm';
import { useUploadsApi } from '@/uploads';

import { DocumentFileError, pickPdf, uploadPdf } from './files';

// Picks a PDF from Files and uploads it to the unit, reporting progress. `run` resolves to
// the ready asset's ID, or null if the member cancelled or it failed (they're told why).
export function useAddPdf() {
  const uploads = useUploadsApi();
  const [progress, setProgress] = useState<number | null>(null);

  const run = async (locationId: string): Promise<string | null> => {
    let picked;
    try {
      picked = await pickPdf();
    } catch (e) {
      if (e instanceof DocumentFileError) Alert.alert('Can’t add that file', e.message);
      else showError('Couldn’t open the file', e);
      return null;
    }
    if (!picked) return null;
    setProgress(0);
    try {
      return await uploadPdf(uploads, locationId, picked, { onProgress: setProgress });
    } catch (e) {
      showError('Couldn’t upload the PDF', e);
      return null;
    } finally {
      setProgress(null);
    }
  };

  return { run, progress, busy: progress !== null };
}
