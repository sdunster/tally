import Share from 'react-native-share';

// Opens the system share sheet with these local JPEGs. Resolves with whether the member
// shared them, rather than closing the sheet.
export async function openShareSheet(urls: string[]): Promise<boolean> {
  const result = await Share.open({ urls, type: 'image/jpeg', failOnCancel: false });
  return result.success;
}
