import type { Contest, Criterion, GridNode, JuryRole } from './types';

/**
 * Barème en arbre : type de jury → catégories → sous-critères, sur autant de niveaux que voulu.
 * Toute ligne sans enfant est notée ; une ligne avec des enfants est un simple titre.
 * Les écrans du juge, le classement et l'export lisent la liste à plat `role.criteria`, calculée ici à l'enregistrement.
 */
export type Grid = Pick<Contest, 'roles' | 'weighting' | 'totalPoints'>;

export const PATH_SEP = ' › ';
/** Écart accepté sur une somme de pourcentages : 3 × 33,33 = 99,99 est bon. */
const TOLERANCE = 0.05;

const round = (n: number, digits: number) => Math.round(n * 10 ** digits) / 10 ** digits;
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
export const isCategory = (n: GridNode) => !!n.children;
const clean = (name: string) => name.trim();

/** Critères notés d'une branche, dans l'ordre, avec le chemin de leurs catégories. */
function leaves(nodes: GridNode[], path: string[] = []): { node: GridNode; group: string }[] {
  return nodes.flatMap((n) => (n.children ? leaves(n.children, [...path, clean(n.name)]) : [{ node: n, group: path.join(PATH_SEP) }]));
}

export const leafCount = (nodes: GridNode[]) => leaves(nodes).length;
export const nodePoints = (n: GridNode): number => (n.children ? sum(n.children.map(nodePoints)) : (n.max ?? 0));

/** Arbre d'un type de jury, en cours de modification ou enregistré. */
export const roleTree = (role: JuryRole): GridNode[] => role.tree ?? treeFromCriteria(role);

/**
 * À appeler sur un concours lu dans la base, avant de le modifier. Une ancienne version de l'app ne change
 * que la liste à plat : si elle ne correspond plus à l'arbre, c'est elle qui fait foi.
 */
export function loadGrid<G extends Grid>(g: G): G {
  const same = (r: JuryRole) => {
    const flat = leaves(r.tree ?? []);
    return (
      flat.length === r.criteria.length &&
      r.criteria.every((c, i) => c.id === flat[i].node.id && c.name === flat[i].node.name && c.group === flat[i].group && c.max === flat[i].node.max)
    );
  };
  if (g.roles.every((r) => !r.tree || same(r))) return g;
  const roles = g.roles.map((r) => (!r.tree || same(r) ? r : { ...r, tree: treeFromCriteria(r) }));
  return g.weighting === 'percent' ? toPercentMode({ ...g, roles }) : { ...g, roles };
}

/** Les anciens concours n'ont qu'une liste à plat : leurs catégories deviennent des titres. */
function treeFromCriteria(role: JuryRole): GridNode[] {
  const root: GridNode[] = [];
  for (const c of role.criteria) {
    let level = root;
    let id = role.id;
    for (const name of c.group.split(PATH_SEP).filter((x) => x.trim())) {
      id += `/${name}`;
      let cat = level.find((n) => n.children && n.name === name);
      if (!cat) level.push((cat = { id, name, children: [] }));
      level = cat.children!;
    }
    level.push({ id: c.id, name: c.name, max: c.max, kind: c.kind ?? 'percent' });
  }
  return root;
}

/** Pourcentages à 2 décimales dont la somme fait exactement 100, proportionnels aux valeurs (égaux si tout est à 0). */
export function shares(values: number[]): number[] {
  if (!values.length) return [];
  const total = sum(values);
  const out = values.map((v) => round(total > 0 ? (v / total) * 100 : 100 / values.length, 2));
  const top = out.indexOf(Math.max(...out));
  out[top] = round(out[top] + 100 - sum(out), 2);
  return out;
}

const weigh = (nodes: GridNode[]): GridNode[] => {
  const w = shares(nodes.map(nodePoints));
  return nodes.map((n, i) => ({ ...n, weight: w[i], ...(n.children && { children: weigh(n.children) }) }));
};

/** Points de chaque critère d'après les pourcentages, qui sont toujours relatifs au niveau du dessus. */
function applyWeights(nodes: GridNode[], points: number): GridNode[] {
  const total = sum(nodes.map((n) => n.weight ?? 0));
  return nodes.map((n) => {
    const mine = total > 0 ? (points * (n.weight ?? 0)) / total : 0;
    return n.children ? { ...n, children: applyWeights(n.children, mine) } : { ...n, max: round(mine, 6) };
  });
}

const weightedTrees = (g: Grid): GridNode[][] => {
  const total = sum(g.roles.map((r) => r.weight ?? 0));
  return g.roles.map((r) => applyWeights(roleTree(r), total > 0 ? ((g.totalPoints ?? 100) * (r.weight ?? 0)) / total : 0));
};

/** Passe en pourcentages : ils sont déduits des points actuels, le total ne change pas. */
export function toPercentMode<G extends Grid>(g: G): G {
  const trees = g.roles.map(roleTree);
  const points = trees.map((t) => sum(t.map(nodePoints)));
  const w = shares(points);
  return {
    ...g,
    weighting: 'percent',
    totalPoints: round(sum(points), 2) || 100,
    roles: g.roles.map((r, i) => ({ ...r, weight: w[i], tree: weigh(trees[i]) })),
  };
}

/** Revient aux points max, déduits des pourcentages. Un critère que les arrondis ont à peine bougé garde ses points. */
export function toPointsMode<G extends Grid>(g: G): G {
  const keep = (before: GridNode[], after: GridNode[]): GridNode[] =>
    after.map((n, i) =>
      n.children
        ? { ...n, children: keep(before[i].children!, n.children) }
        : { ...n, max: Math.abs((before[i].max ?? 0) - n.max!) < 0.1 && before[i].max ? before[i].max : round(n.max!, 2) },
    );
  const trees = weightedTrees(g);
  return { ...g, weighting: 'points', roles: g.roles.map((r, i) => ({ ...r, tree: keep(roleTree(r), trees[i]) })) };
}

/** Grille prête à enregistrer : arbre + liste à plat avec les points de chaque critère. */
export function buildRoles(g: Grid): JuryRole[] {
  const trees = g.weighting === 'percent' ? weightedTrees(g) : g.roles.map(roleTree);
  const tidy = (nodes: GridNode[]): GridNode[] =>
    nodes.map((n) => ({
      id: n.id,
      name: clean(n.name),
      ...(n.weight !== undefined && { weight: n.weight }),
      ...(n.children ? { children: tidy(n.children) } : { max: n.max ?? 0, kind: n.kind ?? 'percent' }),
    }));
  return g.roles.map((r, i) => {
    const tree = tidy(trees[i]);
    return {
      id: r.id,
      name: clean(r.name),
      ...(r.weight !== undefined && { weight: r.weight }),
      tree,
      criteria: leaves(tree).map(
        ({ node, group }): Criterion => ({ id: node.id, group, name: node.name, max: node.max ?? 0, kind: node.kind ?? 'percent' }),
      ),
    };
  });
}

export const weightSum = (list: { weight?: number }[]) => round(sum(list.map((x) => x.weight ?? 0)), 2);

/** « il manque 10 % », « 5 % en trop », ou null si la somme fait 100. */
export function weightGap(list: { weight?: number }[]): string | null {
  const gap = round(100 - weightSum(list), 2);
  if (Math.abs(gap) <= TOLERANCE) return null;
  const txt = String(Math.abs(gap)).replace('.', ',');
  return gap > 0 ? `il manque ${txt} %` : `${txt} % en trop`;
}

/**
 * Ce qui reste à corriger. `blocking` : la grille ne peut pas être enregistrée.
 * `weights` : pourcentages qui ne font pas 100, à corriger avant de lancer le concours.
 */
export function gridIssues(g: Grid): { blocking: string[]; weights: string[] } {
  const blocking: string[] = [];
  const weights: string[] = [];
  const percent = g.weighting === 'percent';
  const zero = (n: { weight?: number }) => percent && !((n.weight ?? 0) > 0);
  const check = (nodes: GridNode[], where: string) => {
    if (!nodes.length) blocking.push(`« ${where} » n'a aucun critère.`);
    const names = nodes.filter(isCategory).map((n) => clean(n.name).toLowerCase());
    if (new Set(names).size < names.length) blocking.push(`Deux catégories de « ${where} » ont le même nom.`);
    for (const n of nodes) {
      const name = clean(n.name);
      if (!name) blocking.push(`Il manque un nom dans « ${where} ».`);
      if (n.children) check(n.children, name || 'Sans nom');
      else if (!percent && !((n.max ?? 0) > 0)) blocking.push(`« ${name || 'Sans nom'} » doit valoir plus de 0 point.`);
      if (zero(n)) weights.push(`« ${name || 'Sans nom'} » est à 0 %.`);
    }
    const gap = percent && nodes.length ? weightGap(nodes) : null;
    if (gap) weights.push(`« ${where} » : ${gap}.`);
  };
  if (!g.roles.length) blocking.push('Ajoute au moins un type de jury.');
  for (const r of g.roles) {
    if (!clean(r.name)) blocking.push('Il manque le nom d’un type de jury.');
    check(roleTree(r), clean(r.name) || 'Sans nom');
    if (zero(r)) weights.push(`« ${clean(r.name) || 'Sans nom'} » est à 0 %.`);
  }
  if (percent) {
    const gap = g.roles.length ? weightGap(g.roles) : null;
    if (gap) weights.push(`Types de jury : ${gap}.`);
    if (!((g.totalPoints ?? 100) > 0)) blocking.push('Le total affiché doit être supérieur à 0.');
  }
  return { blocking, weights };
}

// --- Modifications de l'arbre, par identifiant ---

export function patchNode(nodes: GridNode[], id: string, patch: Partial<GridNode>): GridNode[] {
  return nodes.map((n) => (n.id === id ? { ...n, ...patch } : n.children ? { ...n, children: patchNode(n.children, id, patch) } : n));
}

/** Une catégorie qui perd son dernier sous-critère redevient notée, avec les points qu'elle avait. */
export function removeNode(nodes: GridNode[], id: string): GridNode[] {
  return nodes
    .filter((n) => n.id !== id)
    .map((n) => {
      if (!n.children) return n;
      const children = removeNode(n.children, id);
      if (children.length) return { ...n, children };
      const { children: _none, ...leaf } = n;
      return { ...leaf, max: nodePoints(n), kind: n.kind ?? 'percent' };
    });
}

/**
 * Ajoute à la fin d'une ligne, ou au premier niveau si parentId est null.
 * Une ligne notée qui reçoit son premier sous-critère devient un titre.
 */
export function addNode(nodes: GridNode[], parentId: string | null, node: GridNode): GridNode[] {
  if (parentId === null) return [...nodes, node];
  return nodes.map((n) =>
    n.id === parentId ? { ...n, children: [...(n.children ?? []), node] } : n.children ? { ...n, children: addNode(n.children, parentId, node) } : n,
  );
}

export function categories(nodes: GridNode[], path: string[] = []): { id: string; path: string }[] {
  return nodes.flatMap((n) => {
    if (!n.children) return [];
    const p = [...path, n.name || 'Sans nom'];
    return [{ id: n.id, path: p.join(PATH_SEP) }, ...categories(n.children, p)];
  });
}
