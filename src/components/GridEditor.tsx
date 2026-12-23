import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Badge, Button, Card, Chip, Field, H2, IconButton, Muted, Row, Segmented, T } from '@/components/ui';
import {
  addNode,
  categories,
  type Grid,
  leafCount,
  nodePoints,
  patchNode,
  removeNode,
  roleTree,
  shares,
  toPercentMode,
  toPointsMode,
  weightGap,
  weightSum,
} from '@/lib/grid';
import { fmt } from '@/lib/scoring';
import { newId, type GridNode, type JuryRole } from '@/lib/types';
import { C } from '@/theme/tokens';

/** Niveaux de sous-critères proposés : au-delà, l'écran d'un téléphone devient illisible. */
const MAX_DEPTH = 3;

/** Barème du concours : types de jury, catégories et sous-critères, en points ou en pourcentages. */
export function GridEditor({ grid, onChange, onRemoveRole }: { grid: Grid; onChange: (patch: Partial<Grid>) => void; onRemoveRole: (id: string) => void }) {
  const [openRole, setOpenRole] = useState<string | null>(null);
  const percent = grid.weighting === 'percent';
  const total = percent ? (grid.totalPoints ?? 100) : grid.roles.reduce((s, r) => s + roleTree(r).reduce((a, n) => a + nodePoints(n), 0), 0);
  const setRole = (id: string, patch: Partial<JuryRole>) => onChange({ roles: grid.roles.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const pick = ({ roles, weighting, totalPoints }: Grid) => onChange({ roles, weighting, totalPoints });

  return (
    <Card>
      <H2>Grille de notation</H2>
      <Segmented
        options={[
          { key: 'points', label: 'Points max' },
          { key: 'percent', label: 'Pourcentages' },
        ]}
        value={percent ? 'percent' : 'points'}
        onChange={(mode) => {
          if ((mode === 'percent') !== percent) pick(mode === 'percent' ? toPercentMode(grid) : toPointsMode(grid));
        }}
      />
      <Muted>
        {percent
          ? 'Le concours vaut 100 %. Chaque pourcentage est une part du niveau juste au-dessus : « Présentation » à 20 % dans un jury à 45 % pèse 9 % du concours.'
          : `Total : ${fmt(total)} pts. 80 sur 100 pour un critère à 30 pts donne 24 pts.`}{' '}
        Une catégorie avec des sous-critères est un simple titre ; sans sous-critère, elle est notée. Le bouton + d'une ligne la divise. Le juge ne voit ni les points ni les pourcentages.
      </Muted>
      {!grid.roles.length && (
        <Card style={{ backgroundColor: C.cardAlt }}>
          <T style={{ fontWeight: '700' }}>Commence par ajouter un type de jury</T>
          <Muted>Un type de jury regroupe les juges qui notent la même chose, avec leurs propres critères. Ex. « Technique », « Présentation », « Résultat ». Un seul suffit si tous les juges notent pareil.</Muted>
        </Card>
      )}
      {percent && <NumberField label="Total affiché dans le classement" value={total} onChange={(totalPoints) => onChange({ totalPoints })} />}

      {grid.roles.map((role) => {
        const open = openRole === role.id;
        const tree = roleTree(role);
        const points = tree.reduce((a, n) => a + nodePoints(n), 0);
        const count = leafCount(tree);
        const share = percent ? `${fmt(role.weight ?? 0)} % du concours` : `${fmt(points)} pts (${total ? fmt((points / total) * 100, 1) : 0} %)`;
        return (
          <Card key={role.id} style={{ backgroundColor: C.cardAlt }}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpenRole(open ? null : role.id)}>
              <Row style={{ minHeight: 48 }}>
                <View style={{ flex: 1 }}>
                  <T style={{ fontWeight: '700' }}>{role.name || 'Sans nom'}</T>
                  <Muted>
                    {count} critère{count > 1 ? 's' : ''} · {share}
                  </Muted>
                </View>
                <Icon name={open ? 'down' : 'right'} color={C.muted} />
              </Row>
            </Pressable>
            {open && (
              <>
                <Row wrap style={{ alignItems: 'flex-end' }}>
                <Field containerStyle={{ flexGrow: 3, flexBasis: 180 }} label="Nom du type de jury" value={role.name} onChangeText={(name) => setRole(role.id, { name })} />
                {percent && <NumberField containerStyle={{ flexGrow: 1, flexBasis: 110 }} label="% du concours" value={role.weight ?? 0} onChange={(weight) => setRole(role.id, { weight })} />}
                </Row>
                <Level
                  nodes={tree}
                  all={tree}
                  parent={null}
                  parentName={role.name}
                  depth={0}
                  percent={percent}
                  share={(role.weight ?? 0) / 100}
                  onChange={(next) => setRole(role.id, { tree: next })}
                />
                <Button title="Supprimer ce type de jury" variant="danger" onPress={() => onRemoveRole(role.id)} />
              </>
            )}
          </Card>
        );
      })}
      {percent && <Sum list={grid.roles} name="Types de jury" onEven={() => onChange({ roles: even(grid.roles) })} />}
      <Button
        icon="plus"
        title="Ajouter un type de jury"
        variant="secondary"
        onPress={() => {
          const id = newId();
          onChange({ roles: [...grid.roles, { id, name: `Jury ${grid.roles.length + 1}`, criteria: [], tree: [newLeaf(percent ? 100 : 10)], ...(percent && { weight: grid.roles.length ? 0 : 100 }) }] });
          setOpenRole(id);
        }}
      />
    </Card>
  );
}

const newLeaf = (value: number): GridNode => ({ id: newId(), name: '', kind: 'percent', max: value, weight: value });

const even = <N extends { weight?: number }>(list: N[]): N[] => {
  const w = shares(list.map(() => 1));
  return list.map((n, i) => ({ ...n, weight: w[i] }));
};

/** Un niveau de l'arbre, avec ses boutons d'ajout. `all` : arbre complet du type de jury. */
function Level({
  nodes,
  all,
  parent,
  parentName,
  depth,
  percent,
  share,
  onChange,
}: {
  nodes: GridNode[];
  all: GridNode[];
  parent: string | null;
  parentName: string;
  depth: number;
  percent: boolean;
  /** Part du concours portée par ce niveau, de 0 à 1. */
  share: number;
  onChange: (all: GridNode[]) => void;
}) {
  const [moving, setMoving] = useState<string | null>(null);
  const patch = (id: string, p: Partial<GridNode>) => onChange(patchNode(all, id, p));
  const targets = [{ id: null, path: 'Premier niveau' }, ...categories(all)].filter((t) => t.id !== parent);
  const add = () => onChange(addNode(all, parent, { ...newLeaf(10), weight: 0 }));
  // Le premier sous-critère reprend tout le poids de la ligne, à partager ensuite.
  const split = (n: GridNode) => onChange(addNode(all, n.id, { ...newLeaf(n.max ?? 10), weight: 100, kind: n.kind ?? 'percent' }));

  return (
    <View style={{ gap: 16 }}>
      {nodes.map((n) => {
        const part = share * (n.weight ?? 0);
        const label = n.name || 'cette ligne';
        const weight = percent && (
          <NumberField
            containerStyle={{ flexGrow: 1, flexBasis: 110 }}
            label={parentName ? `% de ${parentName}` : '%'}
            value={n.weight ?? 0}
            onChange={(w) => patch(n.id, { weight: w })}
          />
        );
        const remove = (
          <IconButton icon="trash" tone="danger" label={`Supprimer ${label}`} onPress={() => onChange(removeNode(all, n.id))} />
        );
        if (n.children)
          return (
            <View key={n.id} style={{ gap: 12, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.card }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <T style={{ fontWeight: '700' }}>Titre, sans note</T>
                  <Muted>{percent ? `${fmt(part)} % du concours` : `${fmt(nodePoints(n))} pts`}</Muted>
                </View>
                {remove}
              </Row>
              <Row wrap style={{ alignItems: 'flex-end' }}>
                <Field containerStyle={{ flexGrow: 3, flexBasis: 180 }} label="Nom" value={n.name} onChangeText={(name) => patch(n.id, { name })} />
                {weight}
              </Row>
              <Level
                nodes={n.children}
                all={all}
                parent={n.id}
                parentName={n.name}
                depth={depth + 1}
                percent={percent}
                share={part / 100}
                onChange={onChange}
              />
            </View>
          );
        return (
          <View key={n.id} style={{ gap: 12, paddingLeft: 12, borderLeftWidth: 3, borderColor: C.primary }}>
            <Row wrap style={{ alignItems: 'flex-end' }}>
            <Field containerStyle={{ flexGrow: 3, flexBasis: 180 }} label={parent ? 'Sous-critère noté' : 'Catégorie notée'} value={n.name} onChangeText={(name) => patch(n.id, { name })} />
            {weight || <NumberField containerStyle={{ flexGrow: 1, flexBasis: 110 }} label="Points max" value={n.max ?? 0} onChange={(max) => patch(n.id, { max })} />}
            </Row>
            <Segmented
              options={[
                { key: 'percent', label: 'Note sur 100' },
                { key: 'bool', label: 'Oui / Non' },
              ]}
              value={n.kind === 'bool' ? 'bool' : 'percent'}
              onChange={(kind) => patch(n.id, { kind })}
            />
            <Row style={{ gap: 8 }}>
              <Muted style={{ flex: 1 }}>{percent ? `= ${fmt(part)} % du concours` : ''}</Muted>
              {depth < MAX_DEPTH && <IconButton icon="plus" label={`Diviser ${label} en sous-critères`} onPress={() => split(n)} />}
              {targets.length > 0 && <IconButton icon="swap" label={`Déplacer ${label}`} onPress={() => setMoving(moving === n.id ? null : n.id)} />}
              {remove}
            </Row>
            {moving === n.id && (
              <Row wrap>
                <Muted style={{ width: '100%' }}>Déplacer vers :</Muted>
                {targets.map((t) => (
                  <Chip
                    key={t.id ?? 'root'}
                    label={t.path}
                    active={false}
                    onPress={() => {
                      setMoving(null);
                      onChange(addNode(removeNode(all, n.id), t.id, n));
                    }}
                  />
                ))}
              </Row>
            )}
          </View>
        );
      })}
      {percent && nodes.length > 0 && (
        <Sum
          list={nodes}
          name={parentName || 'Ce niveau'}
          onEven={() => {
            const w = even(nodes);
            onChange(w.reduce((tree, n) => patchNode(tree, n.id, { weight: n.weight }), all));
          }}
        />
      )}
      <Button icon="plus" title={parent ? 'Ajouter un sous-critère' : 'Ajouter une catégorie'} variant="secondary" onPress={add} />
    </View>
  );
}

/** Somme d'un niveau : verte à 100 %, sinon l'écart à corriger. */
function Sum({ list, name, onEven }: { list: { weight?: number }[]; name: string; onEven: () => void }) {
  const gap = weightGap(list);
  return (
    <Row wrap style={{ justifyContent: 'space-between' }}>
      <Badge label={`${name} : ${fmt(weightSum(list))} %${gap ? `, ${gap}` : ''}`} tone={gap ? 'danger' : 'success'} />
      {list.length > 1 && <Button title="Parts égales" variant="ghost" onPress={onEven} />}
    </Row>
  );
}

/** Champ numérique qui laisse taper « 33, » ou un champ vide sans réécrire la saisie. */
export function NumberField({
  label,
  value,
  onChange,
  containerStyle,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  containerStyle?: React.ComponentProps<typeof Field>['containerStyle'];
}) {
  const parse = (t: string) => Math.max(0, Number(t.replace(',', '.')) || 0);
  const [text, setText] = useState(fmt(value));
  // La valeur a changé ailleurs (« Parts égales ») : le texte tapé n'est plus le bon.
  const shown = Math.abs(parse(text) - value) < 0.005 ? text : fmt(value);
  return (
    <Field
      containerStyle={containerStyle}
      label={label}
      value={shown}
      keyboardType="numeric"
      selectTextOnFocus
      onChangeText={(t) => {
        setText(t);
        onChange(parse(t));
      }}
    />
  );
}
