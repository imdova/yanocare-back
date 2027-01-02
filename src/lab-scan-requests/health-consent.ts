/** Every version of the guardian's sentence starts with it. */
export const guardianPrefix = 'health-guardian-';

/** Change these together with the sentences shown on the website. */
export const healthConsentVersions = {
  /** An adult, about themselves. */
  self: 'health-2027-02',
  /** Has the consent of an adult relative. */
  family: 'health-family-2027-02',
  /** The guardian of someone under 18. */
  guardian: `${guardianPrefix}2027-02`,
};

/** Which sentence the sender agreed to. */
export const healthConsentFor = ({
  relation,
  isMinor,
}: {
  relation: 'self' | 'family';
  isMinor?: boolean;
}): string => healthConsentVersions[isMinor ? 'guardian' : relation];

export const isGuardianConsent = (textVersion: string): boolean =>
  textVersion.startsWith(guardianPrefix);
