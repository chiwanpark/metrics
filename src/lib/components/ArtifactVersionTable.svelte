<script lang="ts">
	import { formatBytes } from "../format";
	import { artifactVersionPath, runPath } from "../paths";
	import type { Selection } from "../selection.svelte";
	import type { ArtifactVersionItem } from "../types";
	import Time from "./Time.svelte";

	let {
		items,
		entity,
		project,
		showType = true,
		showRun = true,
		selection,
		selectKey = (item) => item.versionIndex
	}: {
		items: ArtifactVersionItem[];
		entity: string;
		project: string;
		showType?: boolean;
		showRun?: boolean;
		selection?: Selection<number>;
		selectKey?: (item: ArtifactVersionItem) => number;
	} = $props();
</script>

<table class="grid">
	<thead>
		<tr>
			<th class="pin">
				{#if selection}
					<label class="select">
						<input
							type="checkbox"
							aria-label="Select all versions"
							checked={selection.all}
							indeterminate={selection.some}
							onchange={selection.toggleAll}
						/>
						Version
					</label>
				{:else}
					Version
				{/if}
			</th>
			{#if showType}<th>Type</th>{/if}
			<th>Aliases</th>
			<th class="num">Files</th>
			<th class="num">Size</th>
			<th>Created</th>
			{#if showRun}<th>Logged by</th>{/if}
			<th>Description</th>
		</tr>
	</thead>
	<tbody>
		{#each items as item (item.id)}
			{@const label = `${item.name}:v${item.versionIndex}`}
			{@const href = artifactVersionPath(
				entity,
				project,
				item.type,
				item.name,
				`v${item.versionIndex}`
			)}
			<tr>
				<td class="pin">
					{#if selection}
						<span class="select">
							<input
								type="checkbox"
								aria-label="Select {label}"
								value={selectKey(item)}
								bind:group={selection.selected}
							/>
							<a {href}>{label}</a>
						</span>
					{:else}
						<a {href}>{label}</a>
					{/if}
				</td>
				{#if showType}<td>{item.type}</td>{/if}
				<td title={item.aliases.join(", ")}>
					{#each item.aliases as alias (alias)}<span class="tag">{alias}</span>{/each}
				</td>
				<td class="num">{item.fileCount.toLocaleString("en-US")}</td>
				<td class="num">{formatBytes(item.size)}</td>
				<td><Time value={item.createdAt} /></td>
				{#if showRun}
					<td>
						{#if item.runName}
							<a href={runPath(entity, project, item.runName)}>{
								item.runDisplayName ?? item.runName
							}</a>
						{/if}
					</td>
				{/if}
				<td class="muted" title={item.description ?? ""}>{item.description ?? ""}</td>
			</tr>
		{/each}
	</tbody>
</table>
