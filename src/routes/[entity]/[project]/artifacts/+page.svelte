<script lang="ts">
	import ConfirmDialog from "#lib/components/ConfirmDialog.svelte";
	import Pager from "#lib/components/Pager.svelte";
	import Time from "#lib/components/Time.svelte";
	import { formatBytes } from "#lib/format.ts";
	import { artifactPath, artifactVersionPath, projectPath } from "#lib/paths.ts";
	import { Selection } from "#lib/selection.svelte.ts";
	import type { PageProps } from "./$types";

	let { data, params }: PageProps = $props();

	const collections = $derived(data.collections);

	const selection = new Selection(() => collections.items.map((collection) => collection.name));
	const selected = $derived(selection.items);
	const selectedVersions = $derived(
		collections.items
			.filter((collection) => selected.includes(collection.name))
			.reduce((sum, collection) => sum + collection.versionCount, 0)
	);
	let deleting = $state(false);
</script>

<svelte:head>
	<title>{params.project} · Artifacts</title>
</svelte:head>

<div class="toolbar">
	<h1>{params.project}</h1>
	<nav class="views">
		<a href={projectPath(params.entity, params.project)}>Runs</a>
		<span aria-current="page">Artifacts</span>
	</nav>
	<span class="muted">{collections.total.toLocaleString("en-US")} artifacts</span>
	{#if selected.length > 0}
		<button onclick={() => (deleting = true)}>
			Delete {selected.length.toLocaleString("en-US")}
			{selected.length === 1 ? "artifact" : "artifacts"}
		</button>
	{/if}
	<Pager
		page={collections.page}
		pages={collections.pages}
		size={collections.size}
		total={collections.total}
		unit="artifacts"
	/>
</div>
<ConfirmDialog
	bind:open={deleting}
	title={selected.length === 1 ? "Delete artifact" : "Delete artifacts"}
	action="?/deleteArtifacts"
	confirmLabel={selected.length === 1 ? "Delete artifact" : `Delete ${selected.length} artifacts`}
	confirmText={selected.length === 1 ? selected[0] : `${selected.length} artifacts`}
	onDone={selection.clear}
>
	<p>
		{#if selected.length === 1}
			Delete the artifact <strong>{selected[0]}</strong> and its
		{:else}
			Delete {selected.length} artifacts ({#each selected as name, i (name)}{
					i > 0 ? ", " : ""
				}<strong>{name}</strong>{/each}) and their
		{/if}
		{selectedVersions.toLocaleString("en-US")}
		{selectedVersions === 1 ? "version" : "versions"}?
	</p>
	<p>This removes the files that no other artifact version uses. You cannot undo this.</p>
	{#snippet fields()}
		{#each selected as name (name)}
			<input type="hidden" name="artifact" value={name} />
		{/each}
	{/snippet}
</ConfirmDialog>
<div class="table-wrap">
	{#if collections.items.length === 0}
		<div class="empty">No artifacts yet.</div>
	{:else}
		<table class="grid">
			<thead>
				<tr>
					<th class="pin">
						<label class="select">
							<input
								type="checkbox"
								aria-label="Select all artifacts"
								checked={selection.all}
								indeterminate={selection.some}
								onchange={selection.toggleAll}
							/>
							Name
						</label>
					</th>
					<th>Type</th>
					<th class="num">Versions</th>
					<th>Latest</th>
					<th class="num">Size</th>
					<th>Last update</th>
					<th>Created</th>
					<th>Description</th>
				</tr>
			</thead>
			<tbody>
				{#each collections.items as collection (collection.name)}
					<tr>
						<td class="pin" title={collection.name}>
							<span class="select">
								<input
									type="checkbox"
									aria-label="Select {collection.name}"
									value={collection.name}
									bind:group={selection.selected}
								/>
								<a
									href={artifactPath(params.entity, params.project, collection.type, collection.name)}
								>{collection.name}</a>
							</span>
						</td>
						<td>{collection.type}</td>
						<td class="num">{collection.versionCount.toLocaleString("en-US")}</td>
						<td>
							{#if collection.latestVersion !== null}
								<a
									href={artifactVersionPath(
										params.entity,
										params.project,
										collection.type,
										collection.name,
										`v${collection.latestVersion}`
									)}
								>v{collection.latestVersion}</a>
							{/if}
						</td>
						<td class="num">{formatBytes(collection.size)}</td>
						<td><Time value={collection.updatedAt} /></td>
						<td><Time value={collection.createdAt} /></td>
						<td class="muted" title={collection.description ?? ""}>
							{collection.description ?? ""}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
</div>
