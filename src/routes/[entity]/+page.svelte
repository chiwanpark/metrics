<script lang="ts">
	import Time from "#lib/components/Time.svelte";
	import { keyMatcher } from "#lib/format.ts";
	import { projectPath } from "#lib/paths.ts";
	import type { PageProps } from "./$types";

	let { data, params }: PageProps = $props();

	let filter = $state("");

	const projects = $derived(data.projects.filter((project) => keyMatcher(filter)(project.name)));
</script>

<svelte:head>
	<title>Projects · {params.entity}</title>
</svelte:head>

<div class="toolbar">
	<h1>Projects</h1>
	<span class="muted">{data.projects.length}</span>
	<input
		type="search"
		placeholder="Filter projects"
		aria-label="Filter projects"
		bind:value={filter}
	/>
</div>
<div class="table-wrap">
	{#if projects.length === 0}
		<div class="empty">
			{data.projects.length === 0 ? "No projects yet." : "No matching projects."}
		</div>
	{:else}
		<table class="grid">
			<thead>
				<tr>
					<th class="pin">Project</th>
					<th class="num">Runs</th>
					<th>Last update</th>
					<th>Created</th>
				</tr>
			</thead>
			<tbody>
				{#each projects as project (project.name)}
					<tr>
						<td class="pin">
							<a href={projectPath(params.entity, project.name)}>{project.name}</a>
						</td>
						<td class="num">{project.runCount.toLocaleString("en-US")}</td>
						<td><Time value={project.updatedAt} /></td>
						<td><Time value={project.createdAt} /></td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
</div>
