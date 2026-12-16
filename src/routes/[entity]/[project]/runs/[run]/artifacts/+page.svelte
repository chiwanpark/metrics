<script lang="ts">
	import ArtifactVersionTable from "#lib/components/ArtifactVersionTable.svelte";
	import ConfirmDialog from "#lib/components/ConfirmDialog.svelte";
	import { Selection } from "#lib/selection.svelte.ts";
	import type { PageProps } from "./$types";

	let { data, params }: PageProps = $props();

	const output = $derived(data.artifacts.output);
	const selection = new Selection(() => output.map((item) => item.id));
	const selected = $derived(output.filter((item) => selection.items.includes(item.id)));
	const selectedAliases = $derived(
		selected.flatMap((item) => item.aliases.map((alias) => `${item.name}:${alias}`))
	);

	const sections = $derived([
		{ title: "Output artifacts", items: output, showRun: false, selectable: true },
		{ title: "Input artifacts", items: data.artifacts.input, showRun: true, selectable: false }
	]);

	let deleting = $state(false);
</script>

<div class="artifacts">
	{#each sections as section (section.title)}
		<section>
			<div class="head">
				<h2>{section.title} <span class="muted">{section.items.length}</span></h2>
				{#if section.selectable && selected.length > 0}
					<button type="button" onclick={() => (deleting = true)}>
						Delete {selected.length.toLocaleString("en-US")}
						{selected.length === 1 ? "version" : "versions"}
					</button>
				{/if}
			</div>
			{#if section.items.length === 0}
				<div class="empty">No artifacts.</div>
			{:else}
				<div class="wrap">
					<ArtifactVersionTable
						items={section.items}
						entity={params.entity}
						project={params.project}
						showRun={section.showRun}
						selection={section.selectable ? selection : undefined}
						selectKey={(item) => item.id}
					/>
				</div>
			{/if}
		</section>
	{/each}
</div>
<ConfirmDialog
	bind:open={deleting}
	title={selected.length === 1 ? "Delete artifact version" : "Delete artifact versions"}
	action="?/deleteVersions"
	confirmLabel={selected.length === 1 ? "Delete version" : `Delete ${selected.length} versions`}
	onDone={selection.clear}
>
	<p>
		Delete {selected.length === 1 ? "the version" : `${selected.length} versions`}
		{#each selected as item, i (item.id)}{i > 0 ? ", " : ""}<strong>{item.name}:v{
					item.versionIndex
				}</strong>{/each}{
			selectedAliases.length > 0 ? ` and their aliases (${selectedAliases.join(", ")})` : ""
		}?
	</p>
	<p>
		This removes the files that no other artifact version uses. Runs that used these versions lose
		them from their input artifacts. You cannot undo this.
	</p>
	{#snippet fields()}
		{#each selected as item (item.id)}
			<input type="hidden" name="artifact" value={item.id} />
		{/each}
	{/snippet}
</ConfirmDialog>

<style>
	.artifacts {
		flex: 1 1 auto;
		min-height: 0;
		padding: 10px 12px 16px;
		overflow: auto;
	}

	section + section {
		margin-top: 16px;
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 8px;
		min-height: 26px;
		margin-bottom: 6px;
	}

	h2 {
		font-size: 12px;
	}

	h2 .muted {
		font-weight: 400;
	}

	.wrap {
		overflow-x: auto;
		border: 1px solid var(--border);
		border-radius: 6px;
	}
</style>
