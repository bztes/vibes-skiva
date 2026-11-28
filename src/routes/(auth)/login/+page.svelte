<script lang="ts">
	import { getSignupState, login } from '#lib/remote/auth.remote.js';
	import Button from '#lib/components/ui/Button.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Input from '#lib/components/ui/Input.svelte';

	const state = $derived(await getSignupState());
</script>

<svelte:head><title>Log in · Stream</title></svelte:head>

<h1 class="text-xl font-bold">Welcome back</h1>
<p class="mt-1 mb-6 text-sm text-muted">Log in to listen and watch.</p>

<form {...login} class="grid gap-4">
	<Field label="Username" issues={login.fields.username.issues()}>
		<Input {...login.fields.username.as('text')} autocomplete="username" required />
	</Field>
	<Field label="Password" issues={login.fields._password.issues()}>
		<Input {...login.fields._password.as('password')} autocomplete="current-password" required />
	</Field>
	{#each login.fields.allIssues()?.filter((i) => !i.path?.length) ?? [] as issue (issue.message)}
		<p class="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{issue.message}</p>
	{/each}
	<Button type="submit" variant="primary" class="mt-2 w-full" loading={!!login.pending}>
		Log in
	</Button>
</form>

{#if state.open}
	<p class="mt-6 text-center text-sm text-muted">
		No account yet? <a href="/signup" class="font-semibold text-fg hover:underline">Sign up</a>
	</p>
{/if}
