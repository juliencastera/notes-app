<script lang="ts">
  import { DOWNLOAD, REPO } from "./content.ts";
  import Mark from "./parts/Mark.svelte";
</script>

<div class="lost">
  <header class="top wrap"><a class="brand" href="/"><Mark />Notes</a></header>
  <main class="wrap">
    <h1>Cette page n'existe pas.</h1>
    <p class="lead">L'adresse est incomplète, ou elle a changé. Si tu cherchais une note partagée, redemande le lien à la personne qui te l'a envoyé.</p>
    <p class="ways">
      <a class="button" href="/">Découvrir Notes</a>
      <a href={DOWNLOAD}>Télécharger l'application</a>
      <a href={REPO}>Code source</a>
    </p>
  </main>
</div>
