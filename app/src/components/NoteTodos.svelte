<script lang="ts">
  import { ChevronDown, ListChecks, ListTodo } from "@lucide/svelte";

  import { store } from "../lib/store.svelte";
  import { leftOf, leftLabel } from "../lib/todos";
  import { formatDue } from "../lib/tokens";
  import type { TodoRow } from "../lib/types";
  import Tag from "./Tag.svelte";

  /** Les todos de la note, même ceux que l'éditeur ne sait pas montrer en cases. `reveal` mène à leur ligne. */
  let { todos, reveal }: { todos: TodoRow[]; reveal: (line: number) => void } = $props();

  let open = $state(false);
  let trigger = $state<HTMLButtonElement>();
  let panel = $state<HTMLElement>();
  const left = $derived(leftOf(todos));

  /** Sous le bouton, sans sortir de la fenêtre. */
  function place(panel: HTMLElement) {
    const anchor = trigger!.getBoundingClientRect();
    panel.style.maxHeight = `${innerHeight - anchor.bottom - 14}px`;
    panel.style.top = `${anchor.bottom + 6}px`;
    panel.style.left = `${Math.max(8, Math.min(anchor.left, innerWidth - panel.offsetWidth - 8))}px`;
    panel.querySelector<HTMLElement>("input:not(:checked), input")?.focus();
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.stopPropagation();
      open = false;
      trigger?.focus();
      return;
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const row = document.activeElement?.closest("li");
    const next = step > 0 ? row?.nextElementSibling : row?.previousElementSibling;
    next?.querySelector<HTMLElement>(document.activeElement!.tagName)?.focus();
  }
</script>

<svelte:window
  onpointerdown={({ target }) => {
    if (!panel?.contains(target as Node) && !trigger?.contains(target as Node)) open = false;
  }}
  onresize={() => (open = false)}
/>

<button
  class="trigger"
  data-profile={left ? "green" : undefined}
  title="Voir les todos de cette note"
  aria-haspopup="dialog"
  aria-expanded={open}
  bind:this={trigger}
  onclick={() => (open = !open)}
>
  {#if left}<ListTodo size={15} />{:else}<ListChecks size={15} />{/if}{leftLabel(todos)}<ChevronDown size={13} />
</button>
{#if open}
  <div class="popup" role="dialog" tabindex="-1" aria-label="Todos de cette note" bind:this={panel} {@attach place} {onkeydown}>
    <ul>
      {#each todos as todo (todo.line)}
        <li class={{ done: todo.done }}>
          <input
            type="checkbox"
            checked={todo.done}
            aria-label="Terminé : {todo.text}"
            onchange={() => store.toggleTodo(todo)}
          />
          <button
            title="Aller à cette ligne"
            onclick={() => {
              open = false;
              reveal(todo.line);
            }}
          >
            <span>{todo.text || "Todo sans texte"}</span>
            {#each todo.tags as name (name)}<Tag {name} />{/each}
          </button>
          {#if todo.due && !todo.done}<time datetime={todo.due}>{formatDue(todo.due)}</time>{/if}
        </li>
      {/each}
    </ul>
  </div>
{/if}

<style>
  .trigger {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    height: 1.6rem;
    padding: 0 0.4rem 0 0.5rem;
    border: 0;
    border-radius: 6px;
    background: var(--wash, var(--hover));
    color: var(--ink, var(--text));
    font-weight: 500;
    white-space: nowrap;

    &:hover,
    &[aria-expanded="true"] {
      background: color-mix(in oklab, var(--wash, var(--hover)) 85%, var(--profile, var(--muted)));
    }
  }

  .popup {
    z-index: 20;
    width: max-content;
    min-width: 16rem;
    max-width: min(28rem, calc(100vw - 1rem));
    overflow-y: auto;
    outline: none;
    font-size: 0.875rem;
  }

  ul {
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0 0.6rem;
    border-radius: 6px;

    &:hover {
      background: var(--hover);
    }
    & input {
      flex: none;
      width: 1.05rem;
      height: 1.05rem;
      margin: 0;
    }
    & button {
      flex: 1;
      display: flex;
      align-items: baseline;
      gap: 0.5rem;
      min-width: 0;
      padding: 0.35rem 0;
      border: 0;
      background: none;
      text-align: left;
    }
  }

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .done span {
    color: var(--muted);
    text-decoration: line-through;
  }

  time {
    flex: none;
    color: var(--muted);
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
  }
</style>
