<script lang="ts">
  import { THEMES } from "../../app/src/lib/themes.ts";
  import { DOWNLOAD, FILE, KEYS, QUESTIONS, REPO, TOKENS, TREE } from "./content.ts";
  import Mark from "./parts/Mark.svelte";
  import Shot from "./parts/Shot.svelte";
  import { EXAMPLES, HOOK, inFile, look, onScreen, PHRASE, START, understand, type Piece } from "./todo.ts";

  const draft = understand(PHRASE);
  const shown = understand(HOOK).todo;
</script>

{#snippet cut(list: Piece[])}{#each list as piece, i (i)}{#if look(piece)}<span class={look(piece)}>{piece.text}</span>{:else}{piece.text}{/if}{/each}{/snippet}

<a class="skip" href="#contenu">Aller au contenu</a>

<header class="masthead">
  <div class="top wrap">
    <a class="brand" href="/" aria-label="Notes, haut de la page"><Mark />Notes</a>
    <nav aria-label="Principale">
      <a class="wide" href="#todos">Ta liste</a>
      <a class="wide" href="#chez-soi">Tes fichiers</a>
      <a class="wide" href="#serveur">Rappels et partage</a>
      <a href="#questions">Questions</a>
      <a href="#installer">Installer</a>
    </nav>
  </div>
</header>

<main id="contenu">
  <div class="cover"><div class="pitch wrap">
    <h1><span>Tu l'avais noté.</span> <span>Tu as oublié</span> <span>de le faire.</span></h1>
    <div>
      <p class="lead">
        Notes réunit les cases à cocher de toutes tes notes dans une seule liste, rangée par date. Coche d'un côté, c'est fait des deux.
      </p>
      <dl class="example" id="exemple">
        <div><dt>Tu tapes</dt><dd>{HOOK}</dd></div>
        <div><dt>Ta liste</dt><dd class="listed"><i aria-hidden="true"></i><span>{@render cut(onScreen(shown))}</span></dd></div>
        <div><dt>Ton fichier</dt><dd><code>{@render cut(inFile(shown))}</code></dd></div>
      </dl>
      <p class="act">
        <a class="button" href={DOWNLOAD}>Télécharger pour Windows ou Linux</a>
        <small>Debian 12, Ubuntu 22.04 ou plus récent.</small>
      </p>
    </div>
  </div></div>

  <figure class="first wrap">
    <Shot
      name="note"
      narrow="note-m"
      first
      sizes="(max-width: 999px) 1100px, (max-width: 1440px) 91vw, 1312px"
      narrowSizes="92vw"
      alt="La fenêtre de Notes : les carnets à gauche, la liste des notes, puis la note « Week-end au lac d'Annecy » avec ses cases à cocher, une photo du lac et un tableau."
    />
  </figure>

  <section class="todos wrap" id="todos" aria-labelledby="todos-titre">
    <figure>
      <Shot
        name="todos"
        narrow="todos-m"
        narrowSizes="100vw"
        sizes="(max-width: 999px) 91vw, 774px"
        alt="La vue Todos : ce qui est à faire aujourd'hui, dans les sept jours et plus tard, avec la note d'où vient chaque ligne."
      />
    </figure>
    <div>
      <h2 id="todos-titre">Tout ce qu'il te reste à faire, sans relire tes&nbsp;notes.</h2>
      <p>En pleine réunion, tu fais d'une ligne un todo. Il reste dans ta note, à sa place, et apparaît ici à sa date, avec le nom de la note.</p>
      <p>S'il revient chaque mois, cocher le premier écrit le suivant.</p>
      <p>Ta liste de courses n'a rien à faire là ? Un clic droit sur la note, et elle reste à part.</p>
    </div>
  </section>

  <section class="write wrap" id="ecrire" aria-labelledby="ecrire-titre">
    <div class="intro">
      <h2 id="ecrire-titre"><span class="line">Tape « lundi 9h ».</span> <span class="line">Pas de calendrier à&nbsp;ouvrir.</span></h2>
      <p class="lead">Notes comprend la date, range le todo dans ta liste et l'écrit en clair dans un fichier à toi. Essaie avec une chose que tu as à faire cette semaine.</p>
    </div>

    <form class="edition" id="demo">
      <div class="row head">
        <h3>Dans ta liste</h3>
        <h3>Dans ton fichier</h3>
      </div>
      <div class="row draft">
        <div class="seen">
          <label class="hidden" for="phrase">Ajouter un todo</label>
          <div class="paper">
            <p class="echo" aria-hidden="true">{PHRASE.slice(0, draft.from)}<mark>{PHRASE.slice(draft.from, draft.to)}</mark>{PHRASE.slice(draft.to)}</p>
            <textarea id="phrase" rows="1" readonly maxlength="90" placeholder="Ajouter un todo" enterkeyhint="done" autocomplete="off" spellcheck="false" aria-describedby="compris">{PHRASE}</textarea>
          </div>
          <p class="hidden" id="compris" role="status"></p>
        </div>
        <code id="brouillon">{@render cut(inFile(draft.todo))}</code>
        <div class="live tools">
          <button type="submit" class="button">Ajouter à la liste</button>
          <p>Ou essaie {#each EXAMPLES as example, i (example)}<span><button type="button" data-example>{example}</button>{i < EXAMPLES.length - 1 ? "," : "."}</span>{" "}{/each}</p>
        </div>
      </div>
      <ul id="lignes">
        {#each START as todo, i (i)}
          <li class={["row", { done: todo.done }]}>
            <label class="seen"><input type="checkbox" checked={!!todo.done} disabled /><span>{@render cut(onScreen(todo))}</span></label>
            <code>{@render cut(inFile(todo))}</code>
          </li>
        {/each}
      </ul>
    </form>

    <div class="legend">
      <h3>Pour relire la ligne sans&nbsp;Notes</h3>
      <dl>
        {#each TOKENS as [token, meaning] (token)}
          <div><dt><code>{token}</code></dt><dd>{meaning}</dd></div>
        {/each}
      </dl>
    </div>
  </section>

  <section class="keys wrap" id="clavier" aria-labelledby="clavier-titre">
    <div>
      <h2 id="clavier-titre">Quelques lettres, et la note est&nbsp;ouverte.</h2>
      <p>Ctrl+K, le début du titre, Entrée. Tu n'as pas à te rappeler dans quel carnet tu l'as rangée.</p>
      <figure>
        <Shot name="aller" narrow="aller-m" narrowSizes="100vw" sizes="(max-width: 999px) 91vw, 644px" alt="La fenêtre « Aller à » : « vélo » propose la note « Entretien du vélo », le tag « vélo », puis une recherche dans toutes les notes." />
      </figure>
    </div>
    <table>
      <caption class="hidden">Les raccourcis d'origine</caption>
      <thead class="hidden"><tr><th scope="col">Touche</th><th scope="col">Effet</th></tr></thead>
      <tbody>
        {#each KEYS as [keys, effect] (keys)}<tr><th scope="row"><kbd>{keys}</kbd></th><td>{effect}</td></tr>{/each}
      </tbody>
    </table>
  </section>

  <section class="vault" id="chez-soi" aria-labelledby="chez-soi-titre">
    <div class="wrap">
      <div class="intro">
        <h2 id="chez-soi-titre"><span class="line">Au bureau ou chez toi,</span> <span class="line">les mêmes notes.</span> <span class="line">Par ton GitHub.</span></h2>
        <p class="lead">Il n'y a pas de compte Notes : tes PC se synchronisent par un dépôt privé à toi. Chaque note y est un fichier Markdown, que tu ouvres aussi sans l'application. Sans GitHub, tout reste sur ton PC.</p>
      </div>

      <div class="open">
        <ul class="tree" aria-label="Les fichiers d'un dossier de notes">
          {#each TREE as [path, meaning, open] (path)}
            <li class={{ here: open }}><code>{path}</code><span>{meaning}</span></li>
          {/each}
        </ul>
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <pre tabindex="0" role="region" aria-label="Le contenu de la note « Étagère du salon »"><code>{FILE}</code></pre>
      </div>

      <div class="clash">
        <div>
          <h3>Tu as changé la même phrase sur deux&nbsp;PC ?</h3>
          <p>Rien n'est écrasé : Notes garde les deux versions. Tu choisis passage par passage, ou tu gardes deux notes.</p>
        </div>
        <figure>
          <Shot
            name="comparer"
            narrow="comparer-m"
            sizes="(max-width: 999px) 91vw, 716px"
            alt="La comparaison de deux versions de « Étagère du salon », côte à côte : « Trois planches de hêtre » et « Quatre planches de chêne », les mots différents surlignés."
          />
        </figure>
      </div>

      <div class="back">
        <div>
          <h3>Un paragraphe effacé mardi ?</h3>
          <p>Chaque note garde ses versions, jour par jour. Tu reprends le passage perdu, ou toute la note.</p>
        </div>
        <div>
          <h3>Une note supprimée trop vite ?</h3>
          <p>Elle attend 30 jours dans la corbeille, sur tous tes PC. Tu peux changer cette durée.</p>
        </div>
        <div>
          <h3>Tes todos dans un terminal ?</h3>
          <p><code>notes todos</code> affiche la même liste, que l'application soit ouverte ou non. Cette commande se compile depuis le code source.</p>
        </div>
      </div>
    </div>
  </section>

  <section class="server wrap" id="serveur" aria-labelledby="serveur-titre">
    <div>
      <h2 id="serveur-titre">Un rappel sur ton téléphone ? Ajoute ton&nbsp;serveur.</h2>
      <p class="lead">Notes marche très bien sans. Si tu as de quoi faire tourner Docker chez toi, tes rappels arrivent sur Telegram et une note s'envoie par un lien.</p>
      <table>
        <thead><tr><td></td><th scope="col">Sans serveur</th><th scope="col">Avec ton serveur</th></tr></thead>
        <tbody>
          <tr>
            <th scope="row">Synchro</th>
            <td data-col="Sans serveur">Par GitHub. L'application cherche du nouveau chaque minute.</td>
            <td data-col="Avec ton serveur">Pareil, et les changements arrivent aussitôt.</td>
          </tr>
          <tr>
            <th scope="row">Rappels</th>
            <td data-col="Sans serveur">Affichés dans l'application, sans alerte.</td>
            <td data-col="Avec ton serveur">Envoyés sur Telegram, même PC éteints. « Fait » coche le todo dans la note.</td>
          </tr>
          <tr>
            <th scope="row">Partage</th>
            <td data-col="Sans serveur">Non.</td>
            <td data-col="Avec ton serveur">Un lien, à ouvrir sans compte. Il expire après 7 jours, ou quand tu le décides.</td>
          </tr>
        </tbody>
      </table>
      <p class="next"><a href={`${REPO}#serveur`}>Voir comment l'installer</a></p>
    </div>
    <figure>
      <Shot name="partage" sizes="(max-width: 999px) 78vw, 390px" alt="Une note partagée, ouverte sur un téléphone : le titre « Week-end au lac d'Annecy », le texte, les cases et la photo." />
      <figcaption>Ce que voit la personne à qui tu envoies le lien.</figcaption>
    </figure>
  </section>

  <section class="themes" id="couleurs" data-theme="foret" aria-labelledby="couleurs-titre">
    <div class="wrap">
      <div>
        <h2 id="couleurs-titre">Sept thèmes. Celui-ci s'appelle <span aria-live="polite" id="theme">Forêt</span>.</h2>
        <fieldset>
          <legend class="hidden">Thème montré ici</legend>
          {#each THEMES as { id, label } (id)}
            <label><input type="radio" name="theme" value={id} checked={id === "foret"} /><span>{label}</span></label>
          {/each}
        </fieldset>
      </div>
      <div class="stack">
        {#each THEMES as { id, label } (id)}
          <div data-shot={id}>
            <Shot name={`theme-${id}`} narrow={`theme-m-${id}`} sizes="1155px" alt={`La note « Étagère du salon » avec le thème ${label}.`} />
          </div>
        {/each}
      </div>
    </div>
  </section>

  <section class="faq wrap" id="questions" aria-labelledby="questions-titre">
    <h2 id="questions-titre">Avant d'installer</h2>
    <div class="answers">
      {#each QUESTIONS as [question, answer] (question)}
        <div><h3>{question}</h3><p>{answer}</p></div>
      {/each}
    </div>
  </section>

  <section class="install" id="installer" aria-labelledby="installer-titre">
    <div class="wrap">
      <div>
        <h2 id="installer-titre">Installe Notes, écris ta première&nbsp;note.</h2>
        <a class="button" href={DOWNLOAD}>Télécharger pour Windows ou Linux</a>
      </div>
      <div class="systems">
        <div>
          <h3>Windows</h3>
          <p>Ouvre <code>Notes_&lt;version&gt;_x64-setup.exe</code>. Il n'est pas signé : Windows peut afficher un avertissement la première fois.</p>
        </div>
        <div>
          <h3>Debian 12, Ubuntu 22.04 ou plus récent</h3>
          <p>Dans le dossier du téléchargement :<br /><code>sudo apt install ./Notes_&lt;version&gt;_amd64.deb</code></p>
        </div>
        <div>
          <h3>Au premier lancement</h3>
          <p><a href="https://git-scm.com/downloads">Git</a> doit être installé. Choisis un dossier vide pour tes notes et, si tu as plusieurs PC, donne l'adresse d'un dépôt GitHub privé.</p>
        </div>
      </div>
    </div>
  </section>
</main>

<footer>
  <div class="wrap">
    <p class="brand"><Mark night />Notes</p>
    <ul>
      <li><a href={REPO}>Code source</a></li>
      <li><a href={`${REPO}/releases`}>Versions</a></li>
      <li><a href={`${REPO}#utiliser`}>Mode d'emploi</a></li>
      <li><a href={`${REPO}/blob/main/docs/FORMAT.md`}>Format des fichiers</a></li>
    </ul>
    <p class="credits">
      Captures de l'application avec des notes d'exemple. Photo du lac d'Annecy&nbsp;:
      <a href="https://commons.wikimedia.org/wiki/File:Lake_Annecy,_France_(Unsplash).jpg">Aurélien, Dare Pixel</a>, CC0. Caractères&nbsp;:
      <a href="https://github.com/googlefonts/radiocanadadisplay">Radio Canada Big</a> et
      <a href="https://github.com/eigilnikolajsen/commit-mono">Commit Mono</a>, licence OFL. Ni cookie, ni traceur.
    </p>
  </div>
</footer>
