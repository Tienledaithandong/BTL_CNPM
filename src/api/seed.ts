import {
  HUB_CATALOG, PORTS_PER_HUB, PORT_RATED_KW, PRIVATE_SLOTS_PER_HUB,
  SHARED_SLOTS_PER_HUB, initialVehiclesForHub,
} from './hub-catalog.js';
import type { Hub, State } from './types.js';
import seedTemplate from './seed.json' with { type: 'json' };

// seed.ts và seed.json cùng phản ánh một danh mục; test đối chiếu hai nguồn này.
const hubs: Hub[] = HUB_CATALOG.map(({ coordinateSource: _source, ...hub }) => ({ ...hub, location: { ...hub.location } }));

export function createSeed(now: number, slotsPerHub = 15): State {
  if (slotsPerHub === 15) {
    const seed = structuredClone(seedTemplate) as State;
    for (const hub of seed.hubs) hub.lastSeenAt = now;
    for (const vehicle of seed.vehicles) if (vehicle.observedAt !== null) vehicle.observedAt = now;
    return seed;
  }
  const hubRows = hubs.map((hub) => ({ ...hub, lastSeenAt: now }));
  const slots: State['slots'] = [];
  const vehicles: State['vehicles'] = [];
  const points: State['points'] = [];
  for (const hub of hubRows) {
    const sharedCount = Math.max(SHARED_SLOTS_PER_HUB, slotsPerHub - PRIVATE_SLOTS_PER_HUB);
    const totalSlots = sharedCount + PRIVATE_SLOTS_PER_HUB;
    for (let j = 1; j <= totalSlots; ++j) {
      const slotId = hub.id + '-S' + String(j).padStart(2, '0');
      slots.push({ id: slotId, hubId: hub.id, type: j <= sharedCount ? 'SHARED' : 'PRIVATE', vehicleId: null, blocked: false });
    }
    for (const vehicle of initialVehiclesForHub(hub.id, now)) {
      const slot = slots.find(candidate => candidate.id === vehicle.slotId);
      if (!slot) continue;
      slot.vehicleId = vehicle.id;
      vehicles.push(vehicle);
    }
    for (let j = 1; j <= PORTS_PER_HUB; ++j)
      points.push({ id: hub.id + '-C' + j, hubId: hub.id, connectorType: 'TYPE2', ratedKW: PORT_RATED_KW, blocked: false, pluggedVehicleId: null, powered: false });
  }
  return {
    version: 0, hubs: hubRows, vehicles, slots, points, holds: [],
    privateVehicles: [
      { id: 'PV_A', userId: 'STUDENT_A', plate: '59-EA 000.01', capacityKWh: 4, connectorType: 'TYPE2' },
      { id: 'PV_B', userId: 'STUDENT_B', plate: '59-EB 000.02', capacityKWh: 4, connectorType: 'TYPE2' },
    ],
    reservations: [], trips: [], invoices: [], chargingRequests: [], bookings: [], sessions: [],
    alerts: [], incidents: [], orders: [], plans: [], scenarios: [], runs: [], commands: [],
    notifications: [], activity: [], idempotency: {},
    demo: { autoAck: true, pausedHubs: [], physicalEvidence: {} },
  };
}
