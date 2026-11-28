<script lang="ts">
	import { getSignupState, signup } from '#lib/remote/auth.remote.js';
	import Button from '#lib/components/ui/Button.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Input from '#lib/components/ui/Input.svelte';

	const state = $derived(await getSignupState());
</script>

<svelte:head><title>Sign up · Stream</title></svelte:head>

{#if state.first}
	<h1 class="text-xl font-bold">Set up your server</h1>
	<p class="mt-1 mb-6 text-sm text-muted">
		The first account becomes the admin. Signup closes afterwards, you can open it again in the
		settings.
	</p>
{:else}
	<h1 class="text-xl font-bold">Create an account</h1>
	<p class="mt-1 mb-6 text-sm text-muted">Pick a username and a password.</p>
{/if}

<form {...signup} class="grid gap-4">
	<Field label="Username" issues={signup.fields.username.issues()}>
		<Input {...signup.fields.username.as('text')} autocomplete="username" required />
	</Field>
	<Field label="Password" issues={signup.fields._password.issues()}>
		<Input {...signup.fields._password.as('password')} autocomplete="new-password" required />
	</Field>
	<Field label="Repeat password" issues={signup.fields._confirm.issues()}>
		<Input {...signup.fields._confirm.as('password')} autocomplete="new-password" required />
	</Field>
	{#each signup.fields.allIssues()?.filter((i) => !i.path?.length) ?? [] as issue (issue.message)}
		<p class="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{issue.message}</p>
	{/each}
	<Button type="submit" variant="primary" class="mt-2 w-full" loading={!!signup.pending}>
		{state.first ? 'Create admin account' : 'Sign up'}
	</Button>
</form>

{#if !state.first}
	<p class="mt-6 text-center text-sm text-muted">
		Have an account? <a href="/login" class="font-semibold text-fg hover:underline">Log in</a>
	</p>
{/if}
