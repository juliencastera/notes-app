<!-- La case à cocher de la page. Décorative : le titre dit déjà tout. -->
<script lang="ts">
  let { done = false }: { done?: boolean } = $props();
</script>

<span class={["box", { done }]} aria-hidden="true">
  <svg viewBox="0 0 32 32"><path d="M8 16.5l5.5 5.5L24.5 10" pathLength="1" /></svg>
</span>
