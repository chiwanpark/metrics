<script lang="ts">
	import Pager from "#lib/components/Pager.svelte";
	import Time from "#lib/components/Time.svelte";
	import { formatBytes } from "#lib/format.ts";
	import { artifactPath, artifactVersionPath, projectPath } from "#lib/paths.ts";
	import type { PageProps } from "./$types";

	let { data, params }: PageProps = $props();

	const collections = $derived(data.collections);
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
	<Pager
		page={collections.page}
		pages={collections.pages}
		size={collections.size}
		total={collections.total}
		unit="artifacts"
	/>
</div>
<div class="table-wrap">
	{#if collections.items.length === 0}
		<div class="empty">No artifacts yet.</div>
	{:else}
		<table class="grid">
			<thead>
				<tr>
					<th class="pin">Name</th>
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
						<td class="pin">
							<a
								href={artifactPath(params.entity, params.project, collection.type, collection.name)}
							>{collection.name}</a>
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
