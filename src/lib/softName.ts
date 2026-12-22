/** Un nom composé long passe à la ligne après son trait d'union, jamais au milieu d'un mot. Affichage seulement. */
export const softName = (name: string) => name.replace(/-/g, '-\u200B');
