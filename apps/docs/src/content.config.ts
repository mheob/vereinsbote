import { docsLoader, i18nLoader } from '@astrojs/starlight/loaders';
import { docsSchema, i18nSchema } from '@astrojs/starlight/schema';
import { defineCollection } from 'astro:content';

export const collections = {
	docs: defineCollection({ loader: docsLoader(), schema: docsSchema() }),
	// Starlight has no German texts for the search (Pagefind); `src/content/i18n/de.json` brings
	// them, worded like Pagefind's own German translation.
	i18n: defineCollection({ loader: i18nLoader(), schema: i18nSchema() }),
};
