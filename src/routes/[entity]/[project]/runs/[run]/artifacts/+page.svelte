<script lang="ts">
	import ArtifactVersionTable from "#lib/components/ArtifactVersionTable.svelte";
	import type { PageProps } from "./$types";

	let { data, params }: PageProps = $props();

	const sections = $derived([
		{ title: "Output artifacts", items: data.artifacts.output, showRun: false },
		{ title: "Input artifacts", items: data.artifacts.input, showRun: true }
	]);
</script>

<div class="artifacts">
	{#each sections as section (section.title)}
		<section>
			<h2>{section.title} <span class="muted">{section.items.length}</span></h2>
			{#if section.items.length === 0}
				<div class="empty">No artifacts.</div>
			{:else}
				<div class="wrap">
					<ArtifactVersionTable
						items={section.items}
						entity={params.entity}
						project={params.project}
						showRun={section.showRun}
					/>
				</div>
			{/if}
		</section>
	{/each}
</div>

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

	h2 {
		margin-bottom: 6px;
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
