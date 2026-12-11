<script lang="ts">
	import ConfirmDialog from "#lib/components/ConfirmDialog.svelte";
	import Time from "#lib/components/Time.svelte";
	import { keyMatcher } from "#lib/format.ts";
	import { projectPath } from "#lib/paths.ts";
	import { Selection } from "#lib/selection.svelte.ts";
	import type { PageProps } from "./$types";

	let { data, params }: PageProps = $props();

	let filter = $state("");
	let deleting = $state(false);

	const projects = $derived(data.projects.filter((project) => keyMatcher(filter)(project.name)));

	const selection = new Selection(() => projects.map((project) => project.name));
	const selected = $derived(selection.items);
	const selectedRuns = $derived(
		projects
			.filter((project) => selected.includes(project.name))
			.reduce((sum, project) => sum + project.runCount, 0)
	);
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
	{#if selected.length > 0}
		<button onclick={() => (deleting = true)}>
			Delete {selected.length.toLocaleString("en-US")}
			{selected.length === 1 ? "project" : "projects"}
		</button>
	{/if}
</div>
<ConfirmDialog
	bind:open={deleting}
	title={selected.length === 1 ? "Delete project" : "Delete projects"}
	action="?/deleteProjects"
	confirmLabel={selected.length === 1 ? "Delete project" : `Delete ${selected.length} projects`}
	confirmText={selected.length === 1 ? selected[0] : `${selected.length} projects`}
	onDone={selection.clear}
>
	<p>
		{#if selected.length === 1}
			Delete the project <strong>{selected[0]}</strong> and its
		{:else}
			Delete {selected.length} projects ({#each selected as name, i (name)}{
					i > 0 ? ", " : ""
				}<strong>{name}</strong>{/each}) and their
		{/if}
		{selectedRuns.toLocaleString("en-US")}
		{selectedRuns === 1 ? "run" : "runs"} and artifacts?
	</p>
	<p>You cannot undo this.</p>
	{#snippet fields()}
		{#each selected as name (name)}
			<input type="hidden" name="project" value={name} />
		{/each}
	{/snippet}
</ConfirmDialog>
<div class="table-wrap">
	{#if projects.length === 0}
		<div class="empty">
			{data.projects.length === 0 ? "No projects yet." : "No matching projects."}
		</div>
	{:else}
		<table class="grid">
			<thead>
				<tr>
					<th class="pin">
						<label class="select">
							<input
								type="checkbox"
								aria-label="Select all projects"
								checked={selection.all}
								indeterminate={selection.some}
								onchange={selection.toggleAll}
							/>
							Project
						</label>
					</th>
					<th class="num">Runs</th>
					<th>Last update</th>
					<th>Created</th>
				</tr>
			</thead>
			<tbody>
				{#each projects as project (project.name)}
					<tr>
						<td class="pin" title={project.name}>
							<span class="select">
								<input
									type="checkbox"
									aria-label="Select {project.name}"
									value={project.name}
									bind:group={selection.selected}
								/>
								<a href={projectPath(params.entity, project.name)}>{project.name}</a>
							</span>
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
