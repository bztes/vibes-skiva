<script lang="ts">
	import {
		BookAudio,
		Clapperboard,
		Disc3,
		Heart,
		House,
		LibraryBig,
		LoaderCircle,
		LogOut,
		Plus,
		Search,
		Settings,
		UserRound
	} from '@lucide/svelte';
	import { onMount } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { getMe, logout } from '#lib/remote/auth.remote.js';
	import { getLikedIds } from '#lib/remote/library.remote.js';
	import { createPlaylist, getPlaylists } from '#lib/remote/playlists.remote.js';
	import Logo from '#lib/components/app/Logo.svelte';
	import Cover from '#lib/components/app/Cover.svelte';
	import PlayerBar from '#lib/components/app/PlayerBar.svelte';
	import PlaylistPicker from '#lib/components/app/PlaylistPicker.svelte';
	import ThemeToggle from '#lib/components/app/ThemeToggle.svelte';
	import { setLiked } from '#lib/components/app/likes.svelte.js';
	import { uploads } from '#lib/components/app/uploads.svelte.js';
	import Alert from '#lib/components/ui/Alert.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import { errorMessage, toast } from '#lib/components/ui/toast.svelte.js';
	import { player } from '#lib/player.svelte.js';
	import { plural } from '#lib/format.js';

	let { children } = $props();

	const me = $derived(await getMe());
	const playlists = getPlaylists();
	let main: HTMLElement;

	onMount(() => {
		getLikedIds().then(setLiked, () => undefined);
	});

	// the content panel scrolls, not the window
	afterNavigate(({ type }) => {
		if (type !== 'popstate') main?.scrollTo({ top: 0 });
	});

	const path = $derived(page.url.pathname);
	interface NavItem {
		href: string;
		label: string;
		icon: typeof House;
		/** other sections that highlight this item */
		also?: string[];
	}
	const nav: NavItem[] = [
		{ href: '/', label: 'Home', icon: House },
		{ href: '/search', label: 'Search', icon: Search },
		{ href: '/music', label: 'Music', icon: Disc3 },
		{ href: '/audiobooks', label: 'Audiobooks', icon: BookAudio },
		{ href: '/videos', label: 'Videos', icon: Clapperboard }
	];
	/** phones: videos and the rest live on the account page */
	const phoneNav: NavItem[] = [
		...nav.slice(0, 4),
		{
			href: '/account',
			label: 'You',
			icon: UserRound,
			also: ['/liked', '/library', '/settings', '/videos', '/playlists']
		}
	];
	const isActive = (item: NavItem) =>
		item.href === '/'
			? path === '/'
			: [item.href, ...(item.also ?? [])].some((p) => path.startsWith(p));

	async function newPlaylist() {
		try {
			const own = playlists.current?.filter((l) => l.mine).length ?? 0;
			const id = await createPlaylist({ name: `Playlist ${own + 1}` });
			await goto(`/playlists/${id}`);
		} catch (e) {
			toast.error('Could not create the playlist', e);
		}
	}
</script>

<div class="flex h-dvh flex-col overflow-hidden">
	<div class="flex min-h-0 flex-1 gap-2 md:p-2 md:pb-0">
		<!-- sidebar -->
		<aside class="hidden w-64 shrink-0 flex-col gap-2 md:flex lg:w-72">
			<nav class="rounded-2xl bg-surface px-3 py-4">
				<a href="/" class="mb-4 flex px-3"><Logo /></a>
				{#each nav as item (item.href)}
					{@const active = isActive(item)}
					<a
						href={item.href}
						class={[
							'flex items-center gap-4 rounded-lg px-3 py-2 font-semibold transition-colors',
							active ? 'text-fg' : 'text-muted hover:text-fg'
						]}
						aria-current={active ? 'page' : undefined}
					>
						<item.icon class="size-5" strokeWidth={active ? 2.5 : 2} />
						{item.label}
					</a>
				{/each}
			</nav>

			<div class="flex min-h-0 flex-1 flex-col rounded-2xl bg-surface">
				<div class="flex items-center justify-between px-5 pt-4 pb-2">
					<span class="flex items-center gap-3 font-semibold text-muted">
						<LibraryBig class="size-5" /> Your library
					</span>
					<button class="ctl" onclick={newPlaylist} aria-label="New playlist" title="New playlist">
						<Plus class="size-5" />
					</button>
				</div>
				<div class="min-h-0 flex-1 scrollbar-thin overflow-y-auto px-2 pb-2">
					<a
						href="/liked"
						class={[
							'flex items-center gap-3 rounded-lg p-2 transition-colors hover:bg-raised',
							path === '/liked' && 'bg-raised'
						]}
					>
						<span
							class="grid size-11 shrink-0 place-items-center rounded-md bg-linear-to-br from-accent-700 to-accent-300 text-white"
						>
							<Heart class="size-5" fill="currentColor" />
						</span>
						<span class="min-w-0">
							<span class="block truncate font-medium">Liked</span>
							<span class="block text-sm text-muted">Songs, books and videos</span>
						</span>
					</a>
					{#each playlists.current ?? [] as l (l.id)}
						<a
							href="/playlists/{l.id}"
							class={[
								'flex items-center gap-3 rounded-lg p-2 transition-colors hover:bg-raised',
								path === `/playlists/${l.id}` && 'bg-raised'
							]}
						>
							<Cover
								hash={l.covers[0]}
								kind="playlist"
								size={64}
								class="size-11 shrink-0 rounded-md"
							/>
							<span class="min-w-0">
								<span class="block truncate font-medium">{l.name}</span>
								<span class="block truncate text-sm text-muted">
									{l.mine ? 'Playlist' : `By ${l.owner}`} · {plural(l.itemCount, 'track')}
								</span>
							</span>
						</a>
					{/each}
				</div>

				{#if uploads.running}
					<a
						href="/library"
						class="flex items-center gap-2.5 border-t border-line px-5 py-2.5 text-sm hover:bg-raised"
						title="Upload in progress"
					>
						<LoaderCircle class="size-4 shrink-0 animate-spin text-primary" />
						<span class="min-w-0 flex-1 truncate">
							Uploading {Math.min(uploads.finished + 1, uploads.entries.length)} of {uploads.entries
								.length}
						</span>
						<span class="text-xs text-muted tabular-nums">
							{Math.round(uploads.progress * 100)}%
						</span>
					</a>
				{/if}
				<div class="flex items-center gap-1 border-t border-line p-3">
					<a
						href="/account"
						class="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1 hover:bg-raised"
						title="Account"
					>
						<span
							class="grid size-8 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-bold text-link uppercase"
						>
							{me?.username.slice(0, 2)}
						</span>
						<span class="min-w-0">
							<span class="block truncate text-sm font-medium">{me?.username}</span>
							<span class="block text-xs text-muted capitalize">{me?.role}</span>
						</span>
					</a>
					{#if me?.role === 'admin'}
						<a href="/library" class="ctl" aria-label="Manage library" title="Manage library">
							<LibraryBig class="size-4.5" />
						</a>
						<a href="/settings" class="ctl" aria-label="Settings" title="Settings">
							<Settings class="size-4.5" />
						</a>
					{/if}
					<ThemeToggle />
					<form {...logout}>
						<button type="submit" class="ctl" aria-label="Log out" title="Log out">
							<LogOut class="size-4.5" />
						</button>
					</form>
				</div>
			</div>
		</aside>

		<!-- content -->
		<main
			bind:this={main}
			class="relative min-w-0 flex-1 scrollbar-thin overflow-y-auto bg-surface md:rounded-2xl"
		>
			<svelte:boundary>
				{@render children()}
				{#snippet pending()}
					<Loading class="py-40" />
				{/snippet}
				{#snippet failed(error, reset)}
					<div class="p-6">
						<Alert tone="danger" title="Something went wrong">
							{errorMessage(error)}
							{#snippet actions()}<Button size="sm" onclick={reset}>Try again</Button>{/snippet}
						</Alert>
					</div>
				{/snippet}
			</svelte:boundary>
		</main>
	</div>

	<!-- player -->
	<footer class={['shrink-0', player.current ? 'md:py-1' : 'md:h-2']}>
		<PlayerBar />
	</footer>

	<!-- phone navigation -->
	<nav
		class="grid shrink-0 grid-cols-5 border-t border-line bg-bg pb-[env(safe-area-inset-bottom)] md:hidden"
	>
		{#each phoneNav as item (item.href)}
			{@const active = isActive(item)}
			<a
				href={item.href}
				class={[
					'flex flex-col items-center gap-1 py-2 text-[11px] font-medium',
					active ? 'text-fg' : 'text-muted'
				]}
			>
				<item.icon class="size-5.5" strokeWidth={active ? 2.5 : 2} />
				{item.label}
			</a>
		{/each}
	</nav>
</div>

<PlaylistPicker />
