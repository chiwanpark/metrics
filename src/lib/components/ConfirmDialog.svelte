<script lang="ts">
	import { enhance } from "$app/forms";
	import type { Snippet } from "svelte";

	let {
		open = $bindable(false),
		title,
		action,
		confirmLabel,
		confirmText = null,
		pendingLabel = "Deleting…",
		danger = true,
		wide = false,
		onDone,
		children,
		fields
	}: {
		open?: boolean;
		title: string;
		action: string;
		confirmLabel: string;
		confirmText?: string | null;
		pendingLabel?: string;
		danger?: boolean;
		wide?: boolean;
		onDone?: () => void;
		children: Snippet;
		fields?: Snippet;
	} = $props();

	let dialog: HTMLDialogElement | undefined = $state();
	let typed = $state("");
	let pending = $state(false);
	let message = $state("");

	$effect(() => {
		if (!dialog) {
			return;
		}
		if (open && !dialog.open) {
			typed = "";
			message = "";
			dialog.showModal();
		} else if (!open && dialog.open) {
			dialog.close();
		}
	});

	const confirmed = $derived(confirmText === null || typed === confirmText);
</script>

<dialog
	bind:this={dialog}
	class:wide
	onclose={() => (open = false)}
	oncancel={(e) => pending && e.preventDefault()}
>
	<form
		method="POST"
		{action}
		use:enhance={() => {
			pending = true;
			message = "";
			return async ({ result, update }) => {
				pending = false;
				if (result.type === "error") {
					message = String(result.error?.message ?? "The request failed.");
					return;
				}
				if (result.type === "failure") {
					message = String(result.data?.message ?? "The request failed.");
					return;
				}
				open = false;
				onDone?.();
				await update({ navigate: false });
			};
		}}
	>
		<h2>{title}</h2>
		<div class="body">{@render children()}</div>
		{@render fields?.()}
		{#if confirmText !== null}
			<label class="confirm">
				<span>Type <strong class="mono">{confirmText}</strong> to confirm.</span>
				<input type="text" autocomplete="off" spellcheck="false" bind:value={typed} />
			</label>
		{/if}
		{#if message}
			<p class="error" role="alert">{message}</p>
		{/if}
		<div class="buttons">
			<button type="button" onclick={() => (open = false)} disabled={pending}>Cancel</button>
			<button type="submit" class={danger ? "danger" : "primary"} disabled={pending || !confirmed}>
				{pending ? pendingLabel : confirmLabel}
			</button>
		</div>
	</form>
</dialog>

<style>
	dialog {
		width: min(28rem, calc(100vw - 32px));
		padding: 16px;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: var(--bg);
		color: var(--fg);
	}

	dialog.wide {
		width: min(40rem, calc(100vw - 32px));
	}

	dialog::backdrop {
		background: rgb(0 0 0 / 40%);
	}

	h2 {
		margin-bottom: 8px;
		font-size: 14px;
	}

	.body {
		overflow-wrap: anywhere;
	}

	.body :global(p) {
		margin: 0 0 6px;
	}

	.body :global(p:last-child) {
		margin-bottom: 0;
	}

	.confirm {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin-top: 12px;
	}

	.confirm input {
		height: 26px;
		padding: 0 6px;
		border: 1px solid var(--border);
		border-radius: 4px;
		background: var(--bg);
	}

	.error {
		margin: 12px 0 0;
		color: var(--red);
	}

	.buttons {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		margin-top: 16px;
	}

	.danger {
		border-color: var(--red);
		background: var(--red);
		color: #fff;
	}

	.danger:hover:not(:disabled) {
		background: color-mix(in srgb, var(--red) 85%, black);
	}

	.primary {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--bg);
	}

	.primary:hover:not(:disabled) {
		background: color-mix(in srgb, var(--accent) 85%, black);
	}
</style>
