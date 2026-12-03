import type { HubView } from './client';
import { Field, Icon } from './ui';
import { HubLocationsMap } from './google-map';
import { conditionForHub } from './hub-condition';
import type { HubCondition } from './hub-condition';
import normal from './assets/hub-normal.svg';
import atRisk from './assets/hub-at-risk.svg';
import overloaded from './assets/hub-overloaded.svg';
import offline from './assets/hub-offline.svg';

const conditions = {
  normal: { label: 'Bình thường', icon: normal },
  risk: { label: 'Gần đầy', icon: atRisk },
  overloaded: { label: 'Quá tải', icon: overloaded },
  offline: { label: 'Mất cập nhật', icon: offline },
} as const satisfies Record<HubCondition, { label: string; icon: string }>;

export { conditionForHub } from './hub-condition';

export function HubStatus({ hub }: { hub: HubView }) {
  const status = conditionForHub(hub);
  return <span className="hub-status" data-condition={status}><img src={conditions[status].icon} alt="" />{conditions[status].label}</span>;
}

export function CapacityMeter({ label, used, capacity }: { label: string; used: number | null; capacity: number }) {
  const percent = used === null || !capacity ? null : Math.min(100, Math.round(used / capacity * 100));
  return <div className="capacity">
    <div className="row between"><span>{label}</span><strong>{used === null ? '—' : `${used.toLocaleString('vi-VN')}/${capacity}`}{percent !== null ? ` · ${percent}%` : ''}</strong></div>
    <div className="meter capacity-meter" data-condition={percent === null ? 'offline' : percent >= 90 ? 'overloaded' : percent >= 70 ? 'risk' : 'normal'} aria-hidden="true">
      <span style={{ width: `${percent ?? 0}%` }} />
    </div>
  </div>;
}

export function NetworkMap({ hubs, selected, onSelect, showPicker = true }: {
  hubs: HubView[]; selected: string; onSelect: (id: string) => void; showPicker?: boolean;
}) {
  return <section className="network-map" aria-label="Bản đồ mạng lưới Hub">
    <div className="map-heading"><Icon name="map" /><h2>Bản đồ các Hub</h2></div>
    {showPicker && <Field label="Chọn Hub trên bản đồ">
      <select value={selected} onChange={event => onSelect(event.target.value)}>
        <option value="">Tất cả Hub</option>
        {hubs.map(hub => <option key={hub.id} value={hub.id}>{hub.name}</option>)}
      </select>
    </Field>}
    <div className="map-plot">
      <HubLocationsMap hubs={hubs} selected={selected} onSelect={onSelect} />
    </div>
  </section>;
}
