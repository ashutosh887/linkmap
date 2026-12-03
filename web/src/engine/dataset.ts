import { setDatasetPrefix } from './client';
import { selectNamesDirectory } from './names';

export type DatasetId = 'uk' | 'lv';

const LOCATIONS: Record<DatasetId, { prefix: string; names: string }> = {
  uk: { prefix: '', names: 'names' },
  lv: { prefix: '/lv', names: 'lv/names' },
};

let current: DatasetId = 'uk';

export async function selectDataset(id: DatasetId): Promise<void> {
  if (id === current) return;
  current = id;
  selectNamesDirectory(LOCATIONS[id].names);
  await setDatasetPrefix(LOCATIONS[id].prefix);
}
