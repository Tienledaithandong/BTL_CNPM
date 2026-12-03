import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { HUB_CATALOG, HUB_IDS, PORTS_PER_HUB, SLOTS_PER_HUB, migrateHubInfrastructure } from '../src/api/hub-catalog.js';
import { createSeed } from '../src/api/seed.js';
import { Store, validateState } from '../src/api/store.js';
import { formatTimestamp } from '../src/api/time-format.js';
import type { State } from '../src/api/types.js';

const now = Date.UTC(2026, 11, 2, 12);
const expectedIds = ['H_METRO', 'H_KTX', 'H_KTX_B', 'H_BK', 'H_IU', 'H_KHTN'];

function fingerprint(state: State) {
  return {
    bookings: state.bookings,
    trips: state.trips,
    invoices: state.invoices,
    sessions: state.sessions,
    idempotency: state.idempotency,
  };
}

async function writeSnapshot(directory: string, state: State, filename = 'snapshot.json') {
  const wire = JSON.parse(JSON.stringify(state, formatTimestamp));
  const checksum = createHash('sha256').update(JSON.stringify(wire)).digest('hex');
  await writeFile(join(directory, filename), JSON.stringify({ schemaVersion: 2, checksum, state: wire }));
}

function oldThreeHubState(): State {
  const state = createSeed(now);
  const keep = new Set(['H_METRO', 'H_KTX', 'H_BK']);
  state.hubs = state.hubs.filter(hub => keep.has(hub.id));
  state.vehicles = state.vehicles.filter(vehicle => vehicle.hubId !== null && keep.has(vehicle.hubId));
  state.slots = state.slots.filter(slot => keep.has(slot.hubId));
  state.points = state.points.filter(point => keep.has(point.hubId));
  state.version = 17;
  // Dữ liệu lịch sử giả lập để chứng minh migration không xóa hoặc nhân bản.
  state.holds.push({ id: 'HOLD-OLD', slotId: 'H_METRO-S07', hubId: 'H_METRO', ownerType: 'TRIP', ownerId: 'TRIP-OLD', startAt: now - 60_000, endAt: now, status: 'Released' });
  state.reservations.push({ id: 'RES-OLD', userId: 'STUDENT_A', vehicleId: 'EV-01', holdId: 'HOLD-OLD', token: 'abcdef0123', expiresAt: now, status: 'Used', commandId: null, version: 2 });
  state.trips.push({ id: 'TRIP-OLD', userId: 'STUDENT_A', vehicleId: 'EV-01', holdId: 'HOLD-OLD', startedAt: now - 60_000, endedAt: now, version: 2 });
  state.invoices.push({ id: 'INV-OLD', tripId: 'TRIP-OLD', amountVnd: 1000, userId: 'STUDENT_A', createdAt: now });
  state.idempotency['STUDENT_A:retry-old'] = { operation: 'OLD_OPERATION', hash: 'abc', data: { preserved: true }, stateVersion: 16 };
  return state;
}

test('seed has exactly six named Hubs with 15 slots, two 2 kW ports and matching vehicle positions', () => {
  assert.deepEqual(HUB_IDS, expectedIds);
  assert.equal(new Set(HUB_CATALOG.map(hub => `${hub.location.lat},${hub.location.lng}`)).size, 6);
  for (const slotsPerHub of [15, 20]) {
    const state = createSeed(now, slotsPerHub);
    validateState(state);
    assert.deepEqual(state.hubs.map(hub => hub.id), expectedIds);
    assert.equal(state.hubs.find(hub => hub.id === 'H_KTX')?.name, 'Ký túc xá Khu A');
    assert.equal(state.hubs.filter(hub => hub.powerLimitKW === 3).length, 6);
    assert.equal(state.points.length, 6 * PORTS_PER_HUB);
    assert.ok(state.points.every(point => point.ratedKW === 2));
    assert.equal(state.vehicles.length, 18);
    assert.ok(expectedIds.every(id => state.vehicles.some(vehicle => vehicle.hubId === id)));
    if (slotsPerHub === 15) {
      assert.equal(state.slots.length, 6 * SLOTS_PER_HUB);
      for (const id of expectedIds) {
        const slots = state.slots.filter(slot => slot.hubId === id);
        assert.equal(slots.filter(slot => slot.type === 'SHARED').length, 10);
        assert.equal(slots.filter(slot => slot.type === 'PRIVATE').length, 5);
        assert.equal(state.points.filter(point => point.hubId === id).length, 2);
      }
    }
  }
});

test('additive migration fills all six Hubs twice without duplicating resources or touching transactions', () => {
  const state = oldThreeHubState();
  const metro = state.hubs.find(hub => hub.id === 'H_METRO')!;
  const dormitory = state.hubs.find(hub => hub.id === 'H_KTX')!;
  metro.location = { lat: 10.8758, lng: 106.8042 };
  const customLocation = { lat: 10.8786, lng: 106.8032 };
  dormitory.location = customLocation;
  dormitory.powerLimitKW = 5;
  const before = fingerprint(state);
  assert.equal(migrateHubInfrastructure(state, now), true);
  assert.equal(state.hubs.length, 6);
  assert.equal(state.slots.length, 6 * 15);
  assert.equal(state.points.length, 6 * 2);
  assert.equal(state.vehicles.length, 18);
  assert.deepEqual(fingerprint(state), before);
  assert.equal(state.version, 18);
  assert.deepEqual(metro.location, HUB_CATALOG.find(hub => hub.id === 'H_METRO')!.location);
  assert.deepEqual(dormitory.location, customLocation);
  assert.equal(dormitory.powerLimitKW, 5);
  const snapshot = structuredClone(state);
  assert.equal(migrateHubInfrastructure(state, now), false);
  assert.deepEqual(state, snapshot);
});

test('Store.open migrates a temporary old snapshot and persists once, preserving history across restart', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'mobility-six-hubs-'));
  t.after(async () => { await rm(directory, { recursive: true, force: true }); });
  await writeSnapshot(directory, oldThreeHubState());
  const first = await Store.open(directory, () => now);
  const migrated = first.snapshot();
  assert.deepEqual(new Set(migrated.hubs.map(hub => hub.id)), new Set(expectedIds));
  assert.deepEqual(migrated.hubs.slice(0, 3).map(hub => hub.id), ['H_METRO', 'H_KTX', 'H_BK']);
  assert.equal(migrated.version, 18);
  assert.equal(migrated.slots.length, 90);
  assert.equal(migrated.points.length, 12);
  assert.equal(migrated.vehicles.length, 18);
  assert.deepEqual(fingerprint(migrated), fingerprint(oldThreeHubState()));
  const persisted = JSON.parse(await readFile(join(directory, 'snapshot.json'), 'utf8'));
  assert.equal(persisted.state.hubs.length, 6);
  assert.equal(persisted.state.version, 18);
  const backup = JSON.parse(await readFile(join(directory, 'snapshot.prev.json'), 'utf8'));
  assert.equal(backup.state.hubs.length, 3, 'bản trước migration được giữ để phục hồi');
  await first.close();

  const second = await Store.open(directory, () => now);
  assert.deepEqual(second.snapshot(), migrated, 'mở lại không thay đổi hoặc nhân bản dữ liệu');
  assert.deepEqual(fingerprint(second.snapshot()), fingerprint(oldThreeHubState()));
  await second.close();
});

test('Store.open keeps the valid primary when it cannot save the Hub migration', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'mobility-hub-migration-fault-'));
  t.after(async () => { await rm(directory, { recursive: true, force: true }); });
  const primary = oldThreeHubState();
  const backup = structuredClone(primary);
  backup.version--;
  backup.invoices = [];
  await writeSnapshot(directory, primary);
  await writeSnapshot(directory, backup, 'snapshot.prev.json');
  const readPrimary = () => readFile(join(directory, 'snapshot.json'), 'utf8');
  const before = await readPrimary();
  const writeError = new Error('Controlled migration write failure');
  await assert.rejects(Store.open(directory, () => now, stage => {
    if (stage === 'before-backup') throw writeError;
  }), (error: unknown) => error instanceof Error &&
    error.message.includes('Không lưu được bản nâng cấp') && error.cause === writeError);
  assert.equal(await readPrimary(), before);
  const retried = await Store.open(directory, () => now);
  assert.equal(retried.recoveryReason, null);
  assert.equal(retried.snapshot().hubs.length, 6);
  assert.deepEqual(retried.snapshot().invoices, primary.invoices);
  await retried.close();
});
