// Rare collectibles that drift around in specific layers. Each one is found once.
// Collecting all of them unlocks the secret “Quantenantrieb” upgrade.

export interface ArtifactDef {
  id: string;
  name: string;
  layer: number; // minimum layer index where it can appear
  /** Base chance per 100 units of climb inside a valid layer. */
  chance: number;
  lore: string;
  /** Small permanent bonus once collected. */
  bonus: { stat: 'credits' | 'thrust' | 'fuel' | 'luck' | 'damage' | 'hp'; value: number };
}

export const ARTIFACTS: ArtifactDef[] = [
  { id: 'feather', name: 'Goldene Feder', layer: 0, chance: 0.010, lore: 'Ein Vogel hat sie verloren. Er war sehr stolz auf sie.', bonus: { stat: 'credits', value: 0.03 } },
  { id: 'kite', name: 'Verlorener Drachen', layer: 1, chance: 0.008, lore: 'Die Schnur ist noch dran. Irgendwo weint ein Kind.', bonus: { stat: 'luck', value: 0.05 } },
  { id: 'probe', name: 'Wettersonde Nr. 7', layer: 2, chance: 0.007, lore: 'Letzte Messung: „Alles gut hier oben.“', bonus: { stat: 'fuel', value: 0.03 } },
  { id: 'meteorite', name: 'Gefrorener Meteorit', layer: 3, chance: 0.006, lore: 'Er glüht noch. Innen. Irgendwie.', bonus: { stat: 'damage', value: 0.04 } },
  { id: 'plaque', name: 'Goldene Plakette', layer: 4, chance: 0.005, lore: 'Eine Grußbotschaft an wen auch immer. Jetzt an dich.', bonus: { stat: 'credits', value: 0.04 } },
  { id: 'glove', name: 'Astronautenhandschuh', layer: 5, chance: 0.005, lore: 'Seit Jahrzehnten im Orbit. Riecht trotzdem nach Turnhalle.', bonus: { stat: 'hp', value: 0.05 } },
  { id: 'moonrock', name: 'Mondgestein', layer: 6, chance: 0.004, lore: 'Garantiert echt. Hat ein Zertifikat.', bonus: { stat: 'thrust', value: 0.03 } },
  { id: 'crystal', name: 'Singender Kristall', layer: 7, chance: 0.004, lore: 'Summt leise in Moll.', bonus: { stat: 'luck', value: 0.08 } },
  { id: 'signal', name: 'Fremdes Signal', layer: 8, chance: 0.003, lore: '... --- ... aber rückwärts.', bonus: { stat: 'damage', value: 0.06 } },
  { id: 'map', name: 'Die Karte', layer: 9, chance: 0.003, lore: 'Sie zeigt genau diesen Ort. Und einen Pfeil: „Du bist hier.“', bonus: { stat: 'thrust', value: 0.05 } },
];

export const ARTIFACT_BY_ID: Record<string, ArtifactDef> = Object.fromEntries(ARTIFACTS.map((a) => [a.id, a]));
