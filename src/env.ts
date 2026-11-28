import { defineEnvVars } from '@sveltejs/kit/env';

const optional = (value: string | undefined) => (value && value.trim() ? value.trim() : undefined);

export const variables = defineEnvVars({
	DATA_DIR: {
		description: 'Directory for the sqlite database (stream.db), covers and caches.',
		schema: (value) => optional(value) ?? './data'
	},
	LIBRARY_DIR: {
		description:
			'Media library. Contains music/, audiobooks/ and videos/; existing files are indexed in place.',
		schema: (value) => optional(value) ?? './data/library'
	},
	IMPORT_DIR: {
		description:
			'Inbox for new files. They are cleaned up, tagged and moved into the library. Subfolders music/, audiobooks/ and videos/ set the type.',
		schema: (value) => optional(value) ?? './data/import'
	}
});
