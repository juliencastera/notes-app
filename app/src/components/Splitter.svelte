<script lang="ts">
  import { innerWidth } from "svelte/reactivity/window";

  import { fit, type Pane, PANES } from "../lib/panes";
  import { ui } from "../lib/ui.svelte";
  import { t } from "../lib/lang";

  /** Le bord droit d'un volet, qu'on tire pour changer sa largeur. Se place dans le volet. */
  let { pane, label }: { pane: Pane; label: string } = $props();

  const STEP = 16;
  const room = $derived(innerWidth.current ?? Infinity);
  const width = $derived(fit(pane, ui.panes[pane] ?? PANES[pane].usual, room));

  /** Distance entre la souris et le bord au moment de l'appui : le volet ne saute pas. */
  let grip = $state<number | null>(null);

  /** Sans changement, rien n'est retenu : un simple clic dans une petite fenêtre ne rétrécit pas la largeur choisie. */
  function resize(to: number) {
    const next = fit(pane, to, room);
    if (next !== width) ui.setPane(pane, next);
  }

  function follow({ clientX }: PointerEvent) {
    if (grip !== null) resize(clientX - grip);
  }

  function onkeydown(event: KeyboardEvent) {
    const to = { ArrowLeft: width - STEP, ArrowRight: width + STEP, Home: 0, End: Infinity }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    resize(to);
  }
</script>

<!-- Un séparateur qu'on règle est un contrôle, au clavier comme à la souris. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  class={["splitter", { held: grip !== null }]}
  role="separator"
  tabindex="0"
  aria-orientation="vertical"
  aria-label={label}
  aria-valuenow={width}
  aria-valuemin={PANES[pane].least}
  aria-valuemax={fit(pane, Infinity, room)}
  title={t("Tire pour changer la largeur. Double-clic : largeur d'origine", "Drag to change the width. Double-click: original width")}
  onpointerdown={(event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    grip = event.clientX - width;
  }}
  onpointermove={follow}
  onpointerup={(event) => {
    follow(event);
    grip = null;
  }}
  onlostpointercapture={() => (grip = null)}
  ondblclick={() => ui.setPane(pane, null)}
  {onkeydown}
></div>

<style>
  /* Surtout à l'extérieur du volet : son ascenseur reste facile à attraper. */
  .splitter {
    position: absolute;
    inset: 0 -5px 0 auto;
    z-index: 3;
    width: 7px;
    cursor: col-resize;
    touch-action: none;
    outline: none;

    &::after {
      content: "";
      position: absolute;
      inset: 0 auto 0 1px;
      width: 2px;
      background: var(--accent);
      opacity: 0;
      transition: opacity 0.12s;
    }
    /* Un passage rapide de la souris ne l'allume pas. */
    &:hover::after {
      opacity: 0.6;
      transition-delay: 0.12s;
    }
    &:is(.held, :focus-visible)::after {
      opacity: 1;
      transition-delay: 0s;
    }
  }
</style>
