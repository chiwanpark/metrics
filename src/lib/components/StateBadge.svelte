<script lang="ts">
	let { state }: { state: string } = $props();

	const COLORS: Record<string, string> = {
		running: "blue",
		finished: "green",
		failed: "red",
		crashed: "red",
		killed: "red",
		preempting: "amber",
		preempted: "amber"
	};
</script>

<span class="badge {COLORS[state] ?? 'gray'}">{state}</span>

<style>
	.badge {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 0 6px;
		border-radius: 9px;
		background: color-mix(in srgb, var(--color) 14%, transparent);
		color: var(--color);
		font-size: 11px;
		font-weight: 500;
		line-height: 18px;
		white-space: nowrap;
	}

	.badge::before {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: currentColor;
		content: "";
	}

	.blue {
		--color: var(--blue);
	}

	.blue::before {
		animation: pulse 1.6s ease-in-out infinite;
	}

	.green {
		--color: var(--green);
	}

	.red {
		--color: var(--red);
	}

	.amber {
		--color: var(--amber);
	}

	.gray {
		--color: var(--fg-muted);
	}

	@keyframes pulse {
		50% {
			opacity: 0.3;
		}
	}
</style>
