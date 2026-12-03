import type { HubView } from './client';

export const conditions = {
  normal: { label: 'Bình thường' },
  risk: { label: 'Gần đầy' },
  overloaded: { label: 'Quá tải' },
  offline: { label: 'Mất cập nhật' },
} as const;

export type HubCondition = keyof typeof conditions;

export function conditionForHub(hub: HubView): HubCondition {
  if (hub.stale || hub.parkingOccupancyPct === null) return 'offline';
  if (hub.parkingOccupancyPct >= 90) return 'overloaded';
  return hub.parkingOccupancyPct >= 70 ? 'risk' : 'normal';
}
