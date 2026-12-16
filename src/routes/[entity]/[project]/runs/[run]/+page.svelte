<script lang="ts">
	import ConfirmDialog from "#lib/components/ConfirmDialog.svelte";
	import Time from "#lib/components/Time.svelte";
	import Value from "#lib/components/Value.svelte";
	import { keyMatcher } from "#lib/format.ts";
	import {
		formatValueText,
		MAX_SUMMARY_KEY_LENGTH,
		MAX_SUMMARY_VALUE_LENGTH
	} from "#lib/summary-value.ts";
	import type { Entry, PathEntry } from "#lib/types.ts";
	import { enhance } from "$app/forms";
	import { tick } from "svelte";
	import type { PageProps, SubmitFunction } from "./$types";

	let { data, params }: PageProps = $props();

	const MAX_TAG_LENGTH = 64;

	let filter = $state("");
	let internal = $state(false);

	const run = $derived(data.run);
	const live = $derived(run.state === "running" || run.state === "preempting");
	const lastStep = $derived(data.summary.find(([key]) => key === "_step")?.[1]);
	const visible = <T extends Entry | PathEntry>(entries: T[]): T[] => {
		const matches = keyMatcher(filter);
		return entries.filter(([key]) => (internal || !key.startsWith("_")) && matches(key));
	};
	const config = $derived(visible(data.config));
	const summary = $derived(visible(data.summary));

	let addingTag = $state(false);
	let newTag = $state("");
	let tagPending = $state(false);
	let tagMessage = $state("");
	let tagInput: HTMLInputElement | undefined = $state();

	const openTagInput = async () => {
		addingTag = true;
		tagMessage = "";
		await tick();
		tagInput?.focus();
	};

	const closeTagInput = () => {
		addingTag = false;
		newTag = "";
		tagMessage = "";
	};

	const submitTag: SubmitFunction = ({ action }) => {
		tagPending = true;
		tagMessage = "";
		return async ({ result, update }) => {
			tagPending = false;
			if (result.type === "failure") {
				tagMessage = String(result.data?.message ?? "The request failed.");
				return;
			}
			if (result.type === "error") {
				tagMessage = String(result.error?.message ?? "The request failed.");
				return;
			}
			if (action.search.includes("addTag")) {
				newTag = "";
			}
			await update({ reset: false, navigate: false });
		};
	};

	let summaryMode = $state<"add" | "edit">("add");
	let summaryEditing = $state(false);
	let summaryDeleting = $state(false);
	let summaryKey = $state("");
	let summaryPath = $state<string[]>([]);
	let summaryValue = $state("");

	const addSummary = () => {
		summaryMode = "add";
		summaryKey = "";
		summaryPath = [];
		summaryValue = "";
		summaryEditing = true;
	};

	const editSummary = ([key, value, path]: PathEntry) => {
		summaryMode = "edit";
		summaryKey = key;
		summaryPath = path;
		summaryValue = formatValueText(value);
		summaryEditing = true;
	};

	const deleteSummary = ([key, , path]: PathEntry) => {
		summaryKey = key;
		summaryPath = path;
		summaryDeleting = true;
	};

	const info = $derived(
		[
			{ label: "Run path", value: `${params.entity}/${params.project}/${run.name}` },
			{ label: "Hostname", value: run.host },
			{ label: "Program", value: run.program },
			{ label: "Git repository", value: run.repo },
			{ label: "Git commit", value: run.commit },
			{ label: "Group", value: run.groupName },
			{ label: "Job Type", value: run.jobType },
			{ label: "Sweep", value: run.sweepName },
			{ label: "Exit code", value: run.exitCode === null ? null : String(run.exitCode) }
		].filter((item) => item.value !== null && item.value !== "")
	);
</script>

<div class="overview">
	<dl class="info">
		<div>
			<dt>Last update</dt>
			<dd><Time value={run.heartbeatAt ?? run.updatedAt} /></dd>
		</div>
		<div>
			<dt>Last step</dt>
			<dd class="mono">{typeof lastStep === "number" ? lastStep.toLocaleString("en-US") : "—"}</dd>
		</div>
		{#each info as item (item.label)}
			<div>
				<dt>{item.label}</dt>
				<dd title={item.value}>{item.value}</dd>
			</div>
		{/each}
		<div class="wide">
			<dt>Tags</dt>
			<dd class="tags">
				{#each run.tags as tag (tag)}
					<form class="tag" method="POST" action="?/removeTag" use:enhance={submitTag}>
						<input type="hidden" name="tag" value={tag} />
						<span>{tag}</span>
						<button
							type="submit"
							class="remove"
							title="Remove tag"
							aria-label="Remove tag {tag}"
							disabled={tagPending}
						>
							×
						</button>
					</form>
				{/each}
				{#if addingTag}
					<form class="add-tag" method="POST" action="?/addTag" use:enhance={submitTag}>
						<input
							bind:this={tagInput}
							type="text"
							name="tag"
							placeholder="New tag"
							aria-label="New tag"
							autocomplete="off"
							maxlength={MAX_TAG_LENGTH}
							bind:value={newTag}
							onkeydown={(e) => e.key === "Escape" && closeTagInput()}
						/>
						<button type="submit" disabled={tagPending || newTag.trim() === ""}>Add</button>
						<button type="button" onclick={closeTagInput}>Done</button>
					</form>
				{:else}
					<button type="button" class="add" onclick={openTagInput}>+ Add tag</button>
				{/if}
				{#if tagMessage}
					<span class="error" role="alert">{tagMessage}</span>
				{/if}
			</dd>
		</div>
		{#if run.description}
			<div class="wide">
				<dt>Description</dt>
				<dd class="text">{run.description}</dd>
			</div>
		{/if}
		{#if run.notes}
			<div class="wide">
				<dt>Notes</dt>
				<dd class="text">{run.notes}</dd>
			</div>
		{/if}
	</dl>

	<div class="filter">
		<input type="search" placeholder="Filter keys" aria-label="Filter keys" bind:value={filter} />
		<label title="Show keys that start with an underscore">
			<input type="checkbox" bind:checked={internal} />
			Internal keys
		</label>
	</div>

	<div class="panels">
		<section class="panel">
			<h2>Config <span class="muted">{config.length} / {data.config.length}</span></h2>
			{#if config.length === 0}
				<div class="empty">No keys.</div>
			{:else}
				<table class="kv">
					<tbody>
						{#each config as [key, value] (key)}
							<tr>
								<th class="mono" title={key}>{key}</th>
								<td><Value {value} /></td>
							</tr>
						{/each}
					</tbody>
				</table>
			{/if}
		</section>
		<section class="panel">
			<h2 class="with-action">
				<span>Summary <span class="muted">{summary.length} / {data.summary.length}</span></span>
				<button type="button" class="small" onclick={addSummary}>Add</button>
			</h2>
			{#if summary.length === 0}
				<div class="empty">No keys.</div>
			{:else}
				<table class="kv">
					<tbody>
						{#each summary as entry (entry[2].join("\u0000"))}
							{@const [key, value] = entry}
							<tr>
								<th class="mono" title={key}>{key}</th>
								<td><Value {value} /></td>
								<td class="actions">
									<button
										type="button"
										class="small"
										aria-label="Edit {key}"
										onclick={() => editSummary(entry)}
									>
										Edit
									</button>
									<button
										type="button"
										class="small"
										aria-label="Delete {key}"
										onclick={() => deleteSummary(entry)}
									>
										Delete
									</button>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{/if}
		</section>
		{#if run.rewinds.length > 0}
			<section class="panel">
				<h2>Rewinds <span class="muted">{run.rewinds.length}</span></h2>
				<table class="kv">
					<tbody>
						{#each run.rewinds as rewind (rewind.id)}
							<tr>
								<th class="mono">#{rewind.id} at step {rewind.step.toLocaleString("en-US")}</th>
								<td><Time value={rewind.createdAt} /></td>
							</tr>
						{/each}
					</tbody>
				</table>
			</section>
		{/if}
	</div>
</div>

<ConfirmDialog
	bind:open={summaryEditing}
	title={summaryMode === "add" ? "Add summary key" : "Edit summary value"}
	action={summaryMode === "add" ? "?/addSummary" : "?/setSummary"}
	confirmLabel={summaryMode === "add" ? "Add" : "Save"}
	pendingLabel="Saving…"
	danger={false}
	wide
>
	{#if summaryMode === "edit"}
		<p>Key: <strong class="mono">{summaryKey}</strong></p>
	{/if}
	{#if live}
		<p class="muted">
			The run is {run.state}. When the SDK sends the summary again, it replaces this change.
		</p>
	{/if}
	{#snippet fields()}
		{#if summaryMode === "add"}
			<label class="field">
				<span>Key</span>
				<input
					type="text"
					name="key"
					class="mono"
					autocomplete="off"
					spellcheck="false"
					required
					maxlength={MAX_SUMMARY_KEY_LENGTH}
					bind:value={summaryKey}
				/>
			</label>
		{:else}
			<input type="hidden" name="path" value={JSON.stringify(summaryPath)} />
		{/if}
		<label class="field">
			<span>Value</span>
			<textarea
				name="value"
				class="mono"
				rows="6"
				spellcheck="false"
				required
				maxlength={MAX_SUMMARY_VALUE_LENGTH}
				bind:value={summaryValue}
			></textarea>
			<span class="muted hint">
				Enter JSON, such as <code>0.95</code>, <code>true</code>, <code>NaN</code>, <code>[1,
					2]</code>, or <code>{'{"a": 1}'}</code>. Other text is saved as a string.
			</span>
		</label>
	{/snippet}
</ConfirmDialog>
<ConfirmDialog
	bind:open={summaryDeleting}
	title="Delete summary key"
	action="?/deleteSummary"
	confirmLabel="Delete key"
>
	<p>Delete the summary key <strong class="mono">{summaryKey}</strong>?</p>
	{#if live}
		<p class="muted">
			The run is {run.state}. When the SDK sends the summary again, it can add the key back.
		</p>
	{/if}
	{#snippet fields()}
		<input type="hidden" name="path" value={JSON.stringify(summaryPath)} />
	{/snippet}
</ConfirmDialog>

<style>
	.overview {
		flex: 1 1 auto;
		min-height: 0;
		padding: 10px 12px 16px;
		overflow: auto;
	}

	.info {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		gap: 8px 16px;
		margin: 0 0 12px;
	}

	.info > div {
		min-width: 0;
	}

	.info .wide {
		grid-column: 1 / -1;
	}

	dt {
		color: var(--fg-muted);
		font-size: 11px;
	}

	dd {
		margin: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	dd.text {
		white-space: pre-wrap;
	}

	dd.tags {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px;
		margin-top: 2px;
		overflow: visible;
		white-space: normal;
	}

	form.tag {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		margin: 0;
		padding-right: 2px;
	}

	.remove {
		height: 14px;
		padding: 0 3px;
		border: none;
		background: none;
		color: var(--fg-muted);
		line-height: 1;
	}

	.remove:hover:not(:disabled) {
		background: var(--bg-hover);
		color: var(--red);
	}

	.add-tag {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}

	.add-tag input {
		width: 12rem;
		height: 22px;
		padding: 0 6px;
		border: 1px solid var(--border);
		border-radius: 4px;
		background: var(--bg);
	}

	.add-tag button,
	.add,
	.small {
		height: 22px;
		padding: 0 6px;
		font-size: 12px;
	}

	.add {
		border-style: dashed;
		background: none;
		color: var(--fg-muted);
	}

	.error {
		color: var(--red);
	}

	.filter {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 10px;
		margin-bottom: 8px;
	}

	.filter input[type="search"] {
		flex: 1 1 10rem;
		max-width: 24rem;
	}

	.filter label {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}

	.panels {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr));
		align-items: start;
		gap: 12px;
	}

	.panel {
		min-width: 0;
		border: 1px solid var(--border);
		border-radius: 6px;
		overflow: hidden;
	}

	h2 {
		padding: 5px 10px;
		border-bottom: 1px solid var(--border);
		background: var(--bg-soft);
		font-size: 12px;
	}

	h2.with-action {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}

	h2 .small {
		height: 18px;
		margin: -2px 0;
		font-size: 11px;
		font-weight: 400;
	}

	h2 .muted {
		font-weight: 400;
	}

	.kv {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
		font-variant-numeric: tabular-nums;
	}

	.kv tr + tr > * {
		border-top: 1px solid var(--border);
	}

	.kv th,
	.kv td {
		padding: 3px 10px;
		overflow: hidden;
		text-align: left;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.kv th {
		width: 45%;
		color: var(--fg-muted);
		font-weight: 400;
	}

	.kv td.actions {
		width: 112px;
		padding: 1px 6px;
		text-align: right;
	}

	.actions .small {
		height: 20px;
		opacity: 0;
	}

	.kv tr:hover .actions .small,
	.kv tr:focus-within .actions .small {
		opacity: 1;
	}

	@media (hover: none) {
		.actions .small {
			opacity: 1;
		}
	}

	.kv tr:hover > * {
		background: var(--bg-hover);
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin-top: 12px;
	}

	.field input,
	.field textarea {
		width: 100%;
		padding: 4px 6px;
		border: 1px solid var(--border);
		border-radius: 4px;
		background: var(--bg);
		color: var(--fg);
	}

	.field textarea {
		min-height: 6rem;
		resize: vertical;
	}

	.hint {
		font-size: 11px;
	}
</style>
