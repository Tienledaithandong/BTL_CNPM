import type { Hub, Point, Slot, State, Vehicle } from './types.js';

/**
 * Điểm đại diện lấy từ OpenStreetMap, không phải điểm khảo sát cổng ra vào.
 * Nguồn truy vấn được ghi để đối chiếu khi cập nhật seed và migration.
 */
export interface HubDefinition extends Hub {
  coordinateSource: {
    label: string;
    url: string;
    note: string;
  };
}

export const HUB_CATALOG: HubDefinition[] = [
  {
    id: 'H_METRO', name: 'Ga Metro ĐHQG',
    location: { lat: 10.86639, lng: 106.80111 }, powerLimitKW: 3, lastSeenAt: null,
    coordinateSource: {
      label: 'Ga Đại học Quốc gia, tuyến Metro số 1',
      url: 'https://www.openstreetmap.org/?mlat=10.86639&mlon=106.80111#map=18/10.86639/106.80111',
      note: 'Điểm nhà ga đại diện; đối chiếu các kết quả OSM lân cận quanh 10.86630, 106.80120.',
    },
  },
  {
    id: 'H_KTX', name: 'Ký túc xá Khu A',
    location: { lat: 10.8782097, lng: 106.8062384 }, powerLimitKW: 3, lastSeenAt: null,
    coordinateSource: {
      label: 'Ký túc xá Khu A ĐHQG TP.HCM, Tạ Quang Bửu',
      url: 'https://www.openstreetmap.org/node/6691783482',
      note: 'Nút OSM tourism=guest_house mang đúng tên Ký túc xá Khu A.',
    },
  },
  {
    id: 'H_KTX_B', name: 'Ký túc xá Khu B',
    location: { lat: 10.8821432, lng: 106.7825645 }, powerLimitKW: 3, lastSeenAt: null,
    coordinateSource: {
      label: 'Ký túc xá Khu B ĐHQG TP.HCM, Mạc Đĩnh Chi',
      url: 'https://www.openstreetmap.org/node/11562800202',
      note: 'Nút OSM tourism=guest_house mang đúng tên Ký túc xá Khu B; nằm trong khu đất KTX Khu B.',
    },
  },
  {
    id: 'H_BK', name: 'Trường Đại học Bách khoa – ĐHQG TP.HCM',
    location: { lat: 10.8811139, lng: 106.8060415 }, powerLimitKW: 3, lastSeenAt: null,
    coordinateSource: {
      label: 'Trường Đại học Bách khoa (cơ sở 2)',
      url: 'https://www.openstreetmap.org/node/10259341541',
      note: 'Điểm đại diện khuôn viên cơ sở 2 theo kết quả OSM mang tên trường.',
    },
  },
  {
    id: 'H_IU', name: 'Trường Đại học Quốc tế',
    location: { lat: 10.8778839, lng: 106.8015666 }, powerLimitKW: 3, lastSeenAt: null,
    coordinateSource: {
      label: 'Trường Đại học Quốc tế, ĐHQG TP.HCM',
      url: 'https://www.openstreetmap.org/node/6741858303',
      note: 'Nút OSM amenity=university; dùng điểm này thay vì centroid cách đó một đoạn của way khuôn viên.',
    },
  },
  {
    id: 'H_KHTN', name: 'Trường Đại học Khoa học Tự nhiên',
    location: { lat: 10.8762276, lng: 106.7968525 }, powerLimitKW: 3, lastSeenAt: null,
    coordinateSource: {
      label: 'Trường Đại học Khoa học Tự nhiên (cơ sở 2)',
      url: 'https://www.openstreetmap.org/way/1419105579',
      note: 'Centroid kết quả OSM amenity=university cho khuôn viên cơ sở 2; là điểm đại diện, không phải cổng trường.',
    },
  },
];

export const HUB_IDS = HUB_CATALOG.map(hub => hub.id);
export const SLOTS_PER_HUB = 15;
export const SHARED_SLOTS_PER_HUB = 10;
export const PRIVATE_SLOTS_PER_HUB = 5;
export const PORTS_PER_HUB = 2;
export const PORT_RATED_KW = 2;
export const INITIAL_VEHICLE_COUNTS: Record<string, number> = {
  H_METRO: 6, H_KTX: 4, H_BK: 2, H_KTX_B: 2, H_IU: 2, H_KHTN: 2,
};

const hubById = new Map(HUB_CATALOG.map(hub => [hub.id, hub]));

// Tọa độ minh họa của seed cũ trước khi dùng các vị trí trong danh mục.
const legacySeedLocations: Readonly<Record<string, Hub['location'] | undefined>> = {
  H_METRO: { lat: 10.8758, lng: 106.8042 },
  H_KTX: { lat: 10.8786, lng: 106.8031 },
  H_BK: { lat: 10.8803, lng: 106.8053 },
};

export function hubSlots(hubId: string): Slot[] {
  return Array.from({ length: SLOTS_PER_HUB }, (_, index) => ({
    id: `${hubId}-S${String(index + 1).padStart(2, '0')}`,
    hubId,
    type: index < SHARED_SLOTS_PER_HUB ? 'SHARED' : 'PRIVATE',
    vehicleId: null,
    blocked: false,
  }));
}

export function hubPoints(hubId: string): Point[] {
  return Array.from({ length: PORTS_PER_HUB }, (_, index) => ({
    id: `${hubId}-C${index + 1}`,
    hubId,
    connectorType: 'TYPE2',
    ratedKW: PORT_RATED_KW,
    blocked: false,
    pluggedVehicleId: null,
    powered: false,
  }));
}

export function initialVehiclesForHub(hubId: string, now: number): Vehicle[] {
  const firstId: Record<string, number> = { H_METRO: 1, H_KTX: 7, H_BK: 11, H_KTX_B: 13, H_IU: 15, H_KHTN: 17 };
  const first = firstId[hubId];
  const count = INITIAL_VEHICLE_COUNTS[hubId] ?? 0;
  if (!first) return [];
  return Array.from({ length: count }, (_, index) => {
    const number = first + index;
    const batteryPercent = [90, 65, 25, 15][index % 4];
    return {
      id: `EV-${String(number).padStart(2, '0')}`,
      type: number % 2 ? 'Xe đạp điện' : 'Xe máy điện',
      hubId,
      slotId: `${hubId}-S${String(index + 1).padStart(2, '0')}`,
      batteryPercent,
      observedAt: now,
      sequence: 0,
      healthStatus: 'OK',
      mobilityStatus: batteryPercent >= 20 ? 'Available' : 'NeedsCharge',
      allocationOwner: null,
      connectorType: 'TYPE2',
      capacityKWh: 4,
      version: 1,
    };
  });
}

/**
 * Bổ sung Hub và tài nguyên còn thiếu, giữ nguyên mọi bản ghi vận hành hiện có.
 * Hàm có thể chạy lại nhiều lần mà không nhân bản hay ghi đè dữ liệu.
 */
export function migrateHubInfrastructure(state: State, now: number): boolean {
  let changed = false;
  const addSlots = (hubId: string) => {
    const existing = new Set(state.slots.filter(slot => slot.hubId === hubId).map(slot => slot.id));
    for (const slot of hubSlots(hubId)) {
      if (existing.has(slot.id)) continue;
      state.slots.push(slot);
      existing.add(slot.id);
      changed = true;
    }
  };
  const addPoints = (hubId: string) => {
    const existing = new Set(state.points.filter(point => point.hubId === hubId).map(point => point.id));
    for (const point of hubPoints(hubId)) {
      if (existing.has(point.id)) continue;
      state.points.push(point);
      existing.add(point.id);
      changed = true;
    }
  };

  for (const definition of HUB_CATALOG) {
    const existing = state.hubs.find(hub => hub.id === definition.id);
    if (!existing) {
      const { coordinateSource: _coordinateSource, ...hub } = definition;
      state.hubs.push({ ...hub, location: { ...hub.location }, lastSeenAt: now });
      addSlots(definition.id);
      addPoints(definition.id);
      const vehicleIds = new Set(state.vehicles.map(vehicle => vehicle.id));
      for (const vehicle of initialVehiclesForHub(definition.id, now)) {
        if (vehicleIds.has(vehicle.id)) continue;
        const slot = state.slots.find(candidate => candidate.id === vehicle.slotId);
        if (!slot || slot.vehicleId !== null) continue;
        state.vehicles.push(vehicle);
        slot.vehicleId = vehicle.id;
        vehicleIds.add(vehicle.id);
      }
      changed = true;
      continue;
    }
    if (existing.name !== definition.name) {
      existing.name = definition.name;
      changed = true;
    }
    const legacy = legacySeedLocations[existing.id];
    if (legacy && existing.location.lat === legacy.lat && existing.location.lng === legacy.lng) {
      existing.location = { ...definition.location };
      changed = true;
    }
    addSlots(definition.id);
    addPoints(definition.id);
  }
  if (changed) state.version += 1;
  return changed;
}

export function hubDefinition(id: string): HubDefinition | undefined {
  return hubById.get(id);
}
