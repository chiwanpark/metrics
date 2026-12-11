<script lang="ts">
	import ArtifactVersionTable from "#lib/components/ArtifactVersionTable.svelte";
	import ConfirmDialog from "#lib/components/ConfirmDialog.svelte";
	import Pager from "#lib/components/Pager.svelte";
	import { artifactsPath } from "#lib/paths.ts";
	import { Selection } from "#lib/selection.svelte.ts";
	import type { PageProps } from "./$types";

	let { data, params }: PageProps = $props();

	const versions = $derived(data.versions);

	const selection = new Selection(() => versions.items.map((item) => item.versionIndex));
	const selected = $derived(selection.items.toSorted((a, b) => a - b));
	const selectedAliases = $derived(
		versions.items
			.filter((item) => selected.includes(item.versionIndex))
			.flatMap((item) => item.aliases)
	);

	let deleting = $state(false);
	let deletingVersions = $state(false);
</script>

<svelte:head>
	<title>{params.name} · Artifacts · {params.project}</title>
</svelte:head>

<div class="toolbar">
	<h1>{params.name}</h1>
	<span class="tag">{params.type}</span>
	<a href={artifactsPath(params.entity, params.project)}>All artifacts</a>
	<span class="muted">{versions.total.toLocaleString("en-US")} versions</span>
	{#if selected.length > 0}
		<button onclick={() => (deletingVersions = true)}>
			Delete {selected.length.toLocaleString("en-US")}
			{selected.length === 1 ? "version" : "versions"}
		</button>
	{/if}
	<Pager
		page={versions.page}
		pages={versions.pages}
		size={versions.size}
		total={versions.total}
		unit="versions"
	/>
	<button onclick={() => (deleting = true)}>Delete artifact</button>
</div>
<ConfirmDialog
	bind:open={deletingVersions}
	title={selected.length === 1 ? "Delete artifact version" : "Delete artifact versions"}
	action="?/deleteVersions"
	confirmLabel={selected.length === 1 ? "Delete version" : `Delete ${selected.length} versions`}
	onDone={selection.clear}
>
	<p>
		Delete {selected.length === 1 ? "the version" : `${selected.length} versions`}
		{#each selected as index, i (index)}{i > 0 ? ", " : ""}<strong>{params.name}:v{
					index
				}</strong>{/each}{
			selectedAliases.length > 0 ? ` and their aliases (${selectedAliases.join(", ")})` : ""
		}?
	</p>
	<p>This removes the files that no other artifact version uses. You cannot undo this.</p>
	{#snippet fields()}
		{#each selected as index (index)}
			<input type="hidden" name="version" value={index} />
		{/each}
	{/snippet}
</ConfirmDialog>
<ConfirmDialog
	bind:open={deleting}
	title="Delete artifact"
	action="?/delete"
	confirmLabel="Delete artifact"
	confirmText={params.name}
>
	<p>
		Delete the artifact <strong>{params.name}</strong> and its {
			versions.total.toLocaleString("en-US")
		} {versions.total === 1 ? "version" : "versions"}?
	</p>
	<p>This removes the files that no other artifact version uses. You cannot undo this.</p>
</ConfirmDialog>
<div class="table-wrap">
	{#if versions.items.length === 0}
		<div class="empty">No versions yet.</div>
	{:else}
		<ArtifactVersionTable
			items={versions.items}
			entity={params.entity}
			project={params.project}
			showType={false}
			{selection}
		/>
	{/if}
</div>
