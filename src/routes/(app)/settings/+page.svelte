<script lang="ts">
	import { KeyRound, Trash2, UserPlus } from '@lucide/svelte';
	import {
		createUser,
		deleteUser,
		getAppSettings,
		listUsers,
		resetPassword,
		saveSettings,
		setRole
	} from '#lib/remote/admin.remote.js';
	import { getMe } from '#lib/remote/auth.remote.js';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import Dialog from '#lib/components/ui/Dialog.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Input from '#lib/components/ui/Input.svelte';
	import Select from '#lib/components/ui/Select.svelte';
	import Switch from '#lib/components/ui/Switch.svelte';
	import { confirm } from '#lib/components/ui/confirm.svelte.js';
	import { toast } from '#lib/components/ui/toast.svelte.js';
	import { formatDate } from '#lib/format.js';

	const me = $derived(await getMe());
	const settings = $derived(await getAppSettings());
	const users = $derived(await listUsers());

	let adding = $state(false);
	let resetFor = $state<{ id: string; username: string } | null>(null);
	let newPassword = $state('');

	async function save(patch: Parameters<typeof saveSettings>[0]) {
		try {
			await saveSettings(patch);
			toast.success('Saved');
		} catch (e) {
			toast.error('Could not save', e);
		}
	}

	async function remove(u: { id: string; username: string }) {
		const ok = await confirm({
			title: `Delete ${u.username}?`,
			description: 'Their playlists, likes and progress are deleted too. Media files stay.',
			confirmLabel: 'Delete',
			danger: true
		});
		if (ok) await deleteUser(u.id).catch((e) => toast.error('Could not delete', e));
	}

	async function changeRole(id: string, role: 'admin' | 'user') {
		await setRole({ id, role }).catch((e) => {
			toast.error('Could not change the role', e);
			void listUsers().refresh();
		});
	}

	async function doReset(e: SubmitEvent) {
		e.preventDefault();
		if (!resetFor) return;
		try {
			await resetPassword({ id: resetFor.id, password: newPassword });
			toast.success(`Password of ${resetFor.username} changed`, 'They have been logged out.');
			resetFor = null;
			newPassword = '';
		} catch (err) {
			toast.error('Could not change the password', err);
		}
	}

	/** after a successful submit (an effect on `result` would loop through the toast state) */
	const addUser = createUser.enhance(async (form) => {
		if (!(await form.submit())) return;
		const created = form.result?.created;
		if (!created) return;
		toast.success(`Created ${created}`);
		form.element.reset();
		adding = false;
	});
</script>

<svelte:head><title>Settings · Stream</title></svelte:head>

<div class="mx-auto grid max-w-3xl gap-6 px-4 pt-8 pb-12 md:px-6">
	<h1 class="text-3xl font-black tracking-tight">Settings</h1>

	<Card class="bg-raised/50" title="Access">
		<Switch
			label="Open signup"
			description="Anyone who can reach the server can create an account. Turn it off again once everybody is in."
			checked={settings.signupOpen}
			onchange={(e) => save({ signupOpen: e.currentTarget.checked })}
		/>
	</Card>

	<Card class="bg-raised/50" title="Metadata">
		<div class="grid gap-5">
			<Switch
				label="Clean up metadata"
				description="Removes junk like “(Official Video)” or URLs, fixes ALL CAPS, fills missing artist, album and track numbers from file and folder names."
				checked={settings.cleanMetadata}
				onchange={(e) => save({ cleanMetadata: e.currentTarget.checked })}
			/>
			<Switch
				label="Write tags into files"
				description="Cleaned up tags, your edits and covers are saved into the files too, so other players see them. Otherwise only the database is changed."
				checked={settings.writeTags}
				onchange={(e) => save({ writeTags: e.currentTarget.checked })}
			/>
			<Switch
				label="Find covers online"
				description="Albums and books without cover are looked up on iTunes and MusicBrainz (sends artist and title there)."
				checked={settings.fetchCovers}
				onchange={(e) => save({ fetchCovers: e.currentTarget.checked })}
			/>
			<Switch
				label="Find lyrics online"
				description="Songs without lyrics in the file are looked up on LRCLIB when you open the lyrics (sends artist, title, album and duration there)."
				checked={settings.fetchLyrics}
				onchange={(e) => save({ fetchLyrics: e.currentTarget.checked })}
			/>
		</div>
	</Card>

	<Card class="bg-raised/50" title="Users" flush>
		{#snippet actions()}
			<Button size="sm" variant="primary" onclick={() => (adding = true)}>
				<UserPlus /> Add user
			</Button>
		{/snippet}
		<div class="grid px-2 py-3">
			{#each users as u (u.id)}
				<div class="flex flex-wrap items-center gap-3 rounded-lg px-3 py-2 hover:bg-raised">
					<span
						class="grid size-9 place-items-center rounded-full bg-primary/15 text-xs font-bold text-link uppercase"
					>
						{u.username.slice(0, 2)}
					</span>
					<div class="min-w-0 flex-1">
						<p class="truncate font-medium">
							{u.username}
							{#if u.id === me?.id}<Badge tone="primary">you</Badge>{/if}
						</p>
						<p class="text-xs text-muted">since {formatDate(u.createdAt)}</p>
					</div>
					<div class="w-28">
						<Select
							size="sm"
							value={u.role}
							disabled={u.id === me?.id}
							onchange={(e) => changeRole(u.id, e.currentTarget.value as 'admin' | 'user')}
							aria-label="Role of {u.username}"
						>
							<option value="user">User</option>
							<option value="admin">Admin</option>
						</Select>
					</div>
					<Button
						variant="ghost"
						size="icon-sm"
						onclick={() => (resetFor = u)}
						aria-label="Set password of {u.username}"
						title="Set password"
					>
						<KeyRound />
					</Button>
					<Button
						variant="danger-ghost"
						size="icon-sm"
						disabled={u.id === me?.id}
						onclick={() => remove(u)}
						aria-label="Delete {u.username}"
						title="Delete"
					>
						<Trash2 />
					</Button>
				</div>
			{/each}
		</div>
	</Card>

	<p class="text-center text-xs text-muted">vibes-stream {__APP_VERSION__}</p>
</div>

<Dialog bind:open={adding} title="Add user" size="sm">
	<form {...addUser} id="create-user" class="grid gap-4">
		<Field label="Username" issues={createUser.fields.username.issues()}>
			<Input {...createUser.fields.username.as('text')} autocomplete="off" required />
		</Field>
		<Field label="Password" issues={createUser.fields._password.issues()}>
			<Input {...createUser.fields._password.as('password')} autocomplete="new-password" required />
		</Field>
		<Field label="Role">
			<Select {...createUser.fields.role.as('select')}>
				<option value="user">User</option>
				<option value="admin">Admin</option>
			</Select>
		</Field>
	</form>
	{#snippet footer()}
		<Button variant="ghost" onclick={() => (adding = false)}>Cancel</Button>
		<Button type="submit" form="create-user" variant="primary" loading={!!createUser.pending}>
			Create
		</Button>
	{/snippet}
</Dialog>

<Dialog
	open={!!resetFor}
	title="Set password of {resetFor?.username}"
	size="sm"
	onclose={() => (resetFor = null)}
>
	<form id="reset-form" onsubmit={doReset}>
		<Field label="New password" hint="At least 8 characters. The user is logged out everywhere.">
			<Input
				bind:value={newPassword}
				type="password"
				minlength={8}
				autocomplete="new-password"
				required
			/>
		</Field>
	</form>
	{#snippet footer()}
		<Button variant="ghost" onclick={() => (resetFor = null)}>Cancel</Button>
		<Button type="submit" form="reset-form" variant="primary">Set password</Button>
	{/snippet}
</Dialog>
