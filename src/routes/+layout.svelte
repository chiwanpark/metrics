<script lang="ts">
	import "../app.css";
	import favicon from "#lib/assets/favicon.svg";
	import { clock } from "#lib/clock.svelte.ts";
	import { artifactPath, artifactsPath, entityPath, projectPath, runPath } from "#lib/paths.ts";
	import { page } from "$app/state";
	import { onMount } from "svelte";
	import type { LayoutProps } from "./$types";

	let { children }: LayoutProps = $props();

	const params = $derived(page.params as Partial<Record<string, string>>);

	onMount(() => {
		clock.local = true;
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<div class="app">
	<header class="topbar">
		<a class="brand" href="/">metrics</a>
		{#if params.entity}
			<nav class="crumbs" aria-label="Breadcrumb">
				<a href={entityPath(params.entity)}>{params.entity}</a>
				{#if params.project}
					<span class="sep">/</span>
					<a href={projectPath(params.entity, params.project)}>{params.project}</a>
				{/if}
				{#if params.project && params.run}
					<span class="sep">/</span>
					<a href={runPath(params.entity, params.project, params.run)}>{params.run}</a>
				{/if}
				{#if params.project && params.type && params.name}
					<span class="sep">/</span>
					<a href={artifactsPath(params.entity, params.project)}>artifacts</a>
					<span class="sep">/</span>
					<a href={artifactPath(params.entity, params.project, params.type, params.name)}>{
						params.name
					}</a>
				{/if}
			</nav>
		{/if}
		<a
			class="nav"
			href="/api-keys"
			aria-current={page.url.pathname === "/api-keys" ? "page" : undefined}
		>API keys</a>
	</header>
	<main>
		{@render children()}
	</main>
</div>

<style>
	.app {
		display: flex;
		flex-direction: column;
		height: 100vh;
		height: 100dvh;
	}

	.topbar {
		display: flex;
		flex: none;
		align-items: center;
		gap: 12px;
		height: 36px;
		padding: 0 12px;
		border-bottom: 1px solid var(--border);
		background: var(--bg-soft);
	}

	.brand {
		flex: none;
		color: var(--fg);
		font-weight: 700;
		letter-spacing: -0.01em;
	}

	.crumbs {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		overflow: hidden;
		white-space: nowrap;
	}

	.crumbs a {
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.crumbs a:first-child {
		flex: none;
	}

	.sep {
		flex: none;
		color: var(--fg-muted);
	}

	.nav {
		flex: none;
		margin-left: auto;
		color: var(--fg-muted);
	}

	.nav[aria-current="page"] {
		color: var(--fg);
	}

	main {
		display: flex;
		flex: 1 1 auto;
		flex-direction: column;
		min-height: 0;
		overflow: auto;
	}
</style>
