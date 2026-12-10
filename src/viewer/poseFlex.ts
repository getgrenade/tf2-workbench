export interface PoseFlexOverride {
  key: string;
  value: number;
  edited: boolean;
}

export function applyPoseFaceFlex(current: Map<string, number>, name: string, value: number): { values: Map<string, number>; override?: PoseFlexOverride } {
  const values = new Map(current);
  if (values.size) return { values };
  const key = name.toLowerCase();
  values.set(key, value);
  return { values, override: { key, value, edited: false } };
}

export function clearPoseFaceFlex(current: Map<string, number>, override: PoseFlexOverride): Map<string, number> {
  const values = new Map(current);
  if (!override.edited && values.get(override.key) === override.value) values.delete(override.key);
  return values;
}
