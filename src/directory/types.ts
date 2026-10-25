export type DirectoryPhoneNumber = { label: string; number: string };

export type DirectoryEmailAddress = { label: string; address: string };

// A unit in the statewide directory, from SESLogin's `unitDirectory`.
export type DirectoryUnit = {
  id: string;
  name: string;
  // Three capital letters, such as HOR.
  code: string;
  address: string;
  latitude: number;
  longitude: number;
  parentHeadquarters: string;
  phoneNumbers: DirectoryPhoneNumber[];
  emailAddresses: DirectoryEmailAddress[];
  // True while SESLogin invents everything but the id and name; shown as sample details.
  placeholder: boolean;
};

export type DirectoryApi = {
  // Every unit in the state, by name.
  units(): Promise<DirectoryUnit[]>;
};
