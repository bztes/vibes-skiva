import { browser } from '$app/env';

export type ThemeChoice = 'system' | 'light' | 'dark';

/** Same key and logic as the inline script in app.html, which applies it before the first paint. */
const STORAGE_KEY = 'stream-theme';
const THEME_COLOR = { light: '#f4f4f5', dark: '#0f0f10' };

class Theme {
	choice = $state<ThemeChoice>('system');
	#systemDark = $state(false);

	dark = $derived(this.choice === 'system' ? this.#systemDark : this.choice === 'dark');

	constructor() {
		if (!browser) return;
		try {
			const stored = localStorage.getItem(STORAGE_KEY);
			if (stored === 'light' || stored === 'dark') this.choice = stored;
		} catch {
			/* storage blocked: follow the system */
		}
		const media = matchMedia('(prefers-color-scheme: dark)');
		this.#systemDark = media.matches;
		media.addEventListener('change', (e) => {
			this.#systemDark = e.matches;
			this.#apply();
		});
	}

	set(choice: ThemeChoice) {
		this.choice = choice;
		try {
			if (choice === 'system') localStorage.removeItem(STORAGE_KEY);
			else localStorage.setItem(STORAGE_KEY, choice);
		} catch {
			/* only kept for this visit */
		}
		this.#apply();
	}

	/** Switches to the opposite of what is shown now. */
	toggle() {
		this.set(this.dark ? 'light' : 'dark');
	}

	#apply() {
		document.documentElement.classList.toggle('dark', this.dark);
		document
			.querySelector('meta[name="theme-color"]')
			?.setAttribute('content', THEME_COLOR[this.dark ? 'dark' : 'light']);
	}
}

export const theme = new Theme();
