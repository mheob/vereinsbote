import type { PrivacyDocument } from './document';
import { knownLimitsDocument } from './known-limits';
import { processorsDocument } from './processors';
import type { PrivacyLocale, PrivacyProfile } from './profile';
import { recordOfProcessingDocument } from './record-of-processing';

/**
 * Builds the three privacy templates of an instance: the entry for the record of processing
 * activities (Art. 30 GDPR), the list of processors (Art. 28 GDPR) and the known limits, in this
 * order.
 *
 * @param profile The instance's profile, or `GENERIC_PROFILE` for no instance in particular.
 * @param locale The language of the documents.
 * @returns The documents.
 */
function privacyDocuments(
	profile: PrivacyProfile,
	locale: PrivacyLocale,
): readonly PrivacyDocument[] {
	return [
		recordOfProcessingDocument(profile, locale),
		processorsDocument(profile, locale),
		knownLimitsDocument(profile, locale),
	];
}

export { GENERIC_PROFILE } from './profile';
export { DEFAULT_RETENTION, SIGN_IN_PERIODS } from './record-of-processing';
export { privacyDocuments };
export type { Inline, Paragraph, PrivacyDocument, PrivacyDocumentId, Section } from './document';
export type { PrivacyLocale, PrivacyProfile } from './profile';
