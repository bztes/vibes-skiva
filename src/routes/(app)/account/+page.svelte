<script lang="ts">
	import {
		Clapperboard,
		Copy,
		Eye,
		EyeOff,
		Heart,
		LibraryBig,
		LogOut,
		RefreshCw,
		Settings,
		Smartphone
	} from '@lucide/svelte';
	import { onMount } from 'svelte';
	import { changePassword, getMe, logout } from '#lib/remote/auth.remote.js';
	import { getAppAccess, regenerateApiKey } from '#lib/remote/account.remote.js';
	import Button from '#lib/components/ui/Button.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Input from '#lib/components/ui/Input.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import { theme, type ThemeChoice } from '#lib/theme.svelte.js';
	import { confirm } from '#lib/components/ui/confirm.svelte.js';
	import { toast } from '#lib/components/ui/toast.svelte.js';

	const me = $derived(await getMe());
	const access = $derived(await getAppAccess());

	let reveal = $state(false);
	let origin = $state('');
	onMount(() => (origin = location.origin));

	async function copy(text: string, label: string) {
		try {
			await navigator.clipboard.writeText(text);
			toast.success(`${label} copied`);
		} catch {
			toast.error('Could not copy', 'Select the text and copy it by hand.');
		}
	}

	async function regenerate() {
		const ok = await confirm({
			title: 'New app password?',
			description: 'Apps that use the current password are logged out until you enter the new one.',
			confirmLabel: 'Generate'
		});
		if (ok) await regenerateApiKey().catch((e) => toast.error('Failed', e));
	}

	$effect(() => {
		if (changePassword.result?.success) {
			toast.success('Password changed');
		}
	});
</script>

<svelte:head><title>Account · Stream</title></svelte:head>

<div class="mx-auto grid max-w-3xl gap-6 px-4 pt-8 pb-12 md:px-6">
	<div class="flex items-center gap-4">
		<span
			class="grid size-16 place-items-center rounded-full bg-primary/15 text-xl font-bold text-link uppercase"
		>
			{me?.username.slice(0, 2)}
		</span>
		<div class="min-w-0 flex-1">
			<h1 class="truncate text-3xl font-black tracking-tight">{me?.username}</h1>
			<p class="text-sm text-muted capitalize">{me?.role}</p>
		</div>
		<form {...logout.for('account')}>
			<Button type="submit" variant="ghost" size="icon" aria-label="Log out"><LogOut /></Button>
		</form>
	</div>

	<!-- hub for phones, where the sidebar is missing -->
	<div class="grid grid-cols-2 gap-2 md:hidden">
		<a href="/liked" class="flex items-center gap-3 rounded-xl bg-raised p-3 font-semibold">
			<Heart class="size-5 text-primary" /> Liked
		</a>
		<a href="/videos" class="flex items-center gap-3 rounded-xl bg-raised p-3 font-semibold">
			<Clapperboard class="size-5" /> Videos
		</a>
		{#if me?.role === 'admin'}
			<a href="/library" class="flex items-center gap-3 rounded-xl bg-raised p-3 font-semibold">
				<LibraryBig class="size-5" /> Library
			</a>
			<a href="/settings" class="flex items-center gap-3 rounded-xl bg-raised p-3 font-semibold">
				<Settings class="size-5" /> Settings
			</a>
		{/if}
	</div>

	<Card
		class="bg-raised/50"
		title="Apps on your phone"
		description="Any Subsonic app works, e.g. Symfonium, Substreamer, Tempo (Android), Amperfy, play:Sub (iOS), Feishin (desktop)."
	>
		<div class="grid gap-4">
			<Field label="Server">
				<div class="flex gap-2">
					<Input value={origin} readonly mono />
					<Button
						size="icon"
						onclick={() => copy(origin, 'Server address')}
						aria-label="Copy server"
					>
						<Copy />
					</Button>
				</div>
			</Field>
			<Field label="Username">
				<div class="flex gap-2">
					<Input value={access.username} readonly mono />
					<Button
						size="icon"
						onclick={() => copy(access.username, 'Username')}
						aria-label="Copy username"
					>
						<Copy />
					</Button>
				</div>
			</Field>
			<Field
				label="App password"
				hint="Not your login password. It only works for apps and can be replaced at any time."
			>
				<div class="flex gap-2">
					<Input value={reveal ? access.apiKey : '•'.repeat(32)} readonly mono />
					<Button
						size="icon"
						onclick={() => (reveal = !reveal)}
						aria-label={reveal ? 'Hide' : 'Show'}
					>
						{#if reveal}<EyeOff />{:else}<Eye />{/if}
					</Button>
					<Button
						size="icon"
						onclick={() => copy(access.apiKey, 'App password')}
						aria-label="Copy app password"
					>
						<Copy />
					</Button>
					<Button
						size="icon"
						onclick={regenerate}
						aria-label="New app password"
						title="New app password"
					>
						<RefreshCw />
					</Button>
				</div>
			</Field>
			<p class="flex items-start gap-2 text-xs text-muted">
				<Smartphone class="mt-0.5 size-4 shrink-0" />
				Audiobooks are a separate music folder ("Audiobooks") in the apps. Resume positions are synced
				as bookmarks.
			</p>
		</div>
	</Card>

	<Card
		class="bg-raised/50"
		title="Appearance"
		description="System follows the light or dark setting of this device."
	>
		<Tabs
			value={theme.choice}
			onchange={(v) => theme.set(v as ThemeChoice)}
			tabs={[
				{ value: 'system', label: 'System' },
				{ value: 'light', label: 'Light' },
				{ value: 'dark', label: 'Dark' }
			]}
		/>
	</Card>

	<Card class="bg-raised/50" title="Change password">
		<form {...changePassword} class="grid gap-4 sm:max-w-sm">
			<Field label="Current password" issues={changePassword.fields._current.issues()}>
				<Input
					{...changePassword.fields._current.as('password')}
					autocomplete="current-password"
					required
				/>
			</Field>
			<Field label="New password" issues={changePassword.fields._new.issues()}>
				<Input
					{...changePassword.fields._new.as('password')}
					autocomplete="new-password"
					required
				/>
			</Field>
			<Field label="Repeat new password" issues={changePassword.fields._confirm.issues()}>
				<Input
					{...changePassword.fields._confirm.as('password')}
					autocomplete="new-password"
					required
				/>
			</Field>
			<Button
				type="submit"
				variant="primary"
				class="justify-self-start"
				loading={!!changePassword.pending}
			>
				Change password
			</Button>
		</form>
	</Card>
</div>
