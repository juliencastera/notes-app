<script lang="ts">
  import { PARTS, type Part } from "../content.ts";
  import Box from "./Box.svelte";

  let { part }: { part: Part } = $props();
</script>

<h2 class="title" id={`${part}-titre`}><Box /><span>{PARTS.find(([id]) => id === part)![1]}</span></h2>
