/** Ce qui annonce un secret, suivi sur la même ligne de « : », « = » ou d'une case de tableau, puis de quelque chose. */
const NAMED =
  /(?<![\p{L}\d])(mots? de passe|mdp|pass(word|phrase|code)s?|pwd|secrets?|clés? (api|secrète|privée|wi-?fi)|api[ _-]?keys?|(access|auth|api|secret)?[ _-]?(token|jeton)s?|identifiants?|code pin|pin code|iban)[ \t*_`]*[:=|][ \t*_`]*[^\s*_`|]/iu;
/** Des clés qui se reconnaissent à leur forme. */
const SHAPED = /-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(gh[pousr]_|github_pat_|sk-|xox[abpr]-)[\w-]{16,}|\bAKIA[A-Z\d]{16}\b/;

/** Un texte qu'on regretterait peut-être d'avoir partagé. Il ne s'agit que de prévenir : mieux vaut un doute de trop. */
export const looksSecret = (text: string): boolean => NAMED.test(text) || SHAPED.test(text);
