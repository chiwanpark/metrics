<script lang="ts">
	import ConfirmDialog from "#lib/components/ConfirmDialog.svelte";
	import Time from "#lib/components/Time.svelte";
	import { Selection } from "#lib/selection.svelte.ts";
	import { enhance } from "$app/forms";
	import type { PageProps, SubmitFunction } from "./$types";

	let { data }: PageProps = $props();

	let creating = $state(false);
	let message = $state("");
	let created = $state<string | null>(null);
	let copied = $state(false);
	let deleting = $state(false);
	let targets = $state<number[]>([]);

	const selection = new Selection(() => data.apiKeys.map((key) => key.id));
	const selected = $derived(selection.items);

	const submitCreate: SubmitFunction = () => {
		creating = true;
		message = "";
		return async ({ result, update }) => {
			creating = false;
			if (result.type === "success") {
				created = result.data && "apiKey" in result.data ? result.data.apiKey : null;
				copied = false;
			} else if (result.type === "error") {
				message = String(result.error?.message ?? "The request failed.");
				return;
			}
			await update();
		};
	};

	const copy = async () => {
		if (created) {
			await navigator.clipboard.writeText(created);
			copied = true;
		}
	};

	const askDelete = (ids: number[]) => {
		targets = ids;
		deleting = true;
	};
</script>

<svelte:head>
	<title>API keys · metrics</title>
</svelte:head>

<div class="toolbar">
	<h1>API keys</h1>
	<span class="muted">{data.apiKeys.length.toLocaleString("en-US")}</span>
	{#if selected.length > 0}
		<button type="button" onclick={() => askDelete(selected)}>
			Delete {selected.length.toLocaleString("en-US")}
			{selected.length === 1 ? "API key" : "API keys"}
		</button>
	{/if}
	<form class="create" method="POST" action="?/create" use:enhance={submitCreate}>
		<button type="submit" disabled={creating}>
			{creating ? "Creating…" : "New API key"}
		</button>
	</form>
</div>
{#if message}
	<p class="notice error" role="alert">{message}</p>
{/if}
{#if created}
	<div class="notice created" role="status">
		<p>
			Copy the new API key now. The server keeps only a hash of the key, so you cannot see it again.
		</p>
		<div class="key">
			<code class="mono">{created}</code>
			<button type="button" onclick={copy}>{copied ? "Copied" : "Copy"}</button>
			<button type="button" onclick={() => (created = null)}>Close</button>
		</div>
	</div>
{/if}
<div class="table-wrap">
	{#if data.apiKeys.length === 0}
		<div class="empty">No API keys yet.</div>
	{:else}
		<table class="grid">
			<thead>
				<tr>
					<th>
						<label class="select">
							<input
								type="checkbox"
								aria-label="Select all API keys"
								checked={selection.all}
								indeterminate={selection.some}
								onchange={selection.toggleAll}
							/>
							ID
						</label>
					</th>
					<th>Created</th>
					<th class="fill"></th>
				</tr>
			</thead>
			<tbody>
				{#each data.apiKeys as key (key.id)}
					<tr>
						<td class="mono">
							<label class="select">
								<input
									type="checkbox"
									aria-label="Select API key {key.id}"
									value={key.id}
									bind:group={selection.selected}
								/>
								{key.id}
							</label>
						</td>
						<td><Time value={key.createdAt} /></td>
						<td>
							<button type="button" onclick={() => askDelete([key.id])}>Delete</button>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
</div>
<ConfirmDialog
	bind:open={deleting}
	title={targets.length === 1 ? "Delete API key" : "Delete API keys"}
	action="?/delete"
	confirmLabel={targets.length === 1 ? "Delete API key" : `Delete ${targets.length} API keys`}
	onDone={() => (selection.selected = selection.selected.filter((id) => !targets.includes(id)))}
>
	<p>
		Delete {targets.length === 1 ? "the API key" : `${targets.length} API keys:`}
		{#each targets as id, i (id)}{i > 0 ? ", " : ""}<strong class="mono">{id}</strong>{/each}?
	</p>
	<p>
		Programs that use {targets.length === 1 ? "this key" : "these keys"} can no longer send data to
		the server.
	</p>
	<p>You cannot undo this.</p>
	{#snippet fields()}
		{#each targets as id (id)}
			<input type="hidden" name="id" value={id} />
		{/each}
	{/snippet}
</ConfirmDialog>

<style>
	.create {
		margin-left: auto;
	}

	.notice {
		margin: 0;
		padding: 8px 12px;
		border-bottom: 1px solid var(--border);
	}

	.error {
		color: var(--red);
	}

	.created {
		background: color-mix(in srgb, var(--green) 10%, var(--bg));
	}

	.created p {
		margin: 0 0 6px;
	}

	.key {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
	}

	.key code {
		padding: 3px 6px;
		border: 1px solid var(--border);
		border-radius: 4px;
		background: var(--bg);
		overflow-wrap: anywhere;
		user-select: all;
	}

	table.grid th.fill {
		width: 100%;
	}
</style>
