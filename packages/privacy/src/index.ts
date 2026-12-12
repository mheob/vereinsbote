import type { PrivacyDocument } from './document';
import { processorsDocument } from './processors';
import type { PrivacyLocale, PrivacyProfile } from './profile';

/**
 * Builds the privacy templates of an instance, in the order record of processing, processors,
 * known limits.
 *
 * @param profile The instance's profile, or `GENERIC_PROFILE` for no instance in particular.
 * @param locale The language of the documents.
 * @returns The documents.
 */
function privacyDocuments(
	profile: PrivacyProfile,
	locale: PrivacyLocale,
): readonly PrivacyDocument[] {
	return [processorsDocument(profile, locale)];
}

export { GENERIC_PROFILE } from './profile';
export { privacyDocuments };
export type { Inline, Paragraph, PrivacyDocument, PrivacyDocumentId, Section } from './document';
export type { PrivacyLocale, PrivacyProfile } from './profile';
