<script lang="ts">
	import { page } from "$app/state";
</script>

<svelte:head>
	<title>{page.status} · metrics</title>
</svelte:head>

<div class="error">
	<h1>{page.status}</h1>
	<p class="muted">{page.error?.message}</p>
	<a href="/">Go to projects</a>
</div>

<style>
	.error {
		padding: 32px 16px;
		text-align: center;
	}

	h1 {
		font-size: 28px;
	}

	p {
		margin: 4px 0 12px;
	}
</style>
