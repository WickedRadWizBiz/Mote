import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateSolarAngle, getDeviceCoordinates, getSolarPhase, getAtmosphericPalette } from './solarMath';

test('solar angle calculates reasonable values for noon and midnight', () => {
  const noon = new Date('2026-06-21T12:00:00Z');
  const angleNoon = calculateSolarAngle(noon, { latitude: 37.77, longitude: 0 });
  assert.ok(angleNoon > 40, `Noon solar angle should be high, got ${angleNoon}`);

  const midnight = new Date('2026-06-21T00:00:00Z');
  const angleMidnight = calculateSolarAngle(midnight, { latitude: 37.77, longitude: 0 });
  assert.ok(angleMidnight < 0, `Midnight solar angle should be negative, got ${angleMidnight}`);
});

test('solar phase maps accurately to elevation ranges', () => {
  assert.equal(getSolarPhase(40), 'daylight');
  assert.equal(getSolarPhase(15), 'goldenHour');
  assert.equal(getSolarPhase(2), 'dusk');
  assert.equal(getSolarPhase(-8), 'sunrise');
  assert.equal(getSolarPhase(-30), 'night');
});

test('atmospheric palettes provide correct pigment specifications', () => {
  const day = getAtmosphericPalette('daylight');
  assert.equal(day.canvasBg, '#FAF3EB');
  assert.equal(day.inkColor, '#1E1B18');

  const night = getAtmosphericPalette('night');
  assert.equal(night.canvasBg, '#0C0F14');
  assert.equal(night.inkColor, '#D8DCE3');

  const dynamicNoon = getAtmosphericPalette('dynamic', 50);
  assert.equal(dynamicNoon.phase, 'daylight');
  assert.ok(dynamicNoon.canvasBg.startsWith('#'));
});

// Published 2026 times, local to each city. Sources: sunrisesunset.io (all but New Delhi;
// San Francisco in June also matches timeanddate.com to the minute) and sunrise-sunset.org (New Delhi).
const PUBLISHED_SUN_TIMES: [city: string, lat: number, lon: number, date: string, offset: string, sunrise: string, sunset: string][] = [
  ['San Francisco', 37.77, -122.42, '2026-03-20', '-07:00', '07:12', '19:22'],
  ['San Francisco', 37.77, -122.42, '2026-06-21', '-07:00', '05:47', '20:35'],
  ['San Francisco', 37.77, -122.42, '2026-11-03', '-08:00', '06:36', '17:09'],
  ['San Francisco', 37.77, -122.42, '2026-12-21', '-08:00', '07:20', '16:55'],
  ['New York', 40.71, -74.01, '2026-03-20', '-04:00', '06:58', '19:09'],
  ['New York', 40.71, -74.01, '2026-06-21', '-04:00', '05:24', '20:31'],
  ['New York', 40.71, -74.01, '2026-11-03', '-05:00', '06:27', '16:50'],
  ['New York', 40.71, -74.01, '2026-12-21', '-05:00', '07:15', '16:32'],
  ['London', 51.51, -0.13, '2026-03-20', '+00:00', '06:02', '18:14'],
  ['London', 51.51, -0.13, '2026-06-21', '+01:00', '04:41', '21:23'],
  ['London', 51.51, -0.13, '2026-11-03', '+00:00', '06:56', '16:31'],
  ['London', 51.51, -0.13, '2026-12-21', '+00:00', '08:02', '15:55'],
  ['Sydney', -33.87, 151.21, '2026-03-20', '+11:00', '06:57', '19:07'],
  ['Sydney', -33.87, 151.21, '2026-06-21', '+10:00', '06:59', '16:54'],
  ['Sydney', -33.87, 151.21, '2026-11-03', '+11:00', '05:52', '19:25'],
  ['Sydney', -33.87, 151.21, '2026-12-21', '+11:00', '05:39', '20:06'],
  ['New Delhi', 28.61, 77.21, '2026-12-01', '+05:30', '06:56', '17:24'],
  ['New Delhi', 28.61, 77.21, '2026-12-21', '+05:30', '07:09', '17:29'],
];

// At sunrise and sunset the sun's centre is 0.833 degrees below the horizon
// (refraction plus the sun's own radius).
const HORIZON_DEG = -0.833;
const TEN_MINUTES = 10 * 60 * 1000;

test('sun crosses the horizon at published sunrise and sunset times', () => {
  for (const [city, latitude, longitude, date, offset, sunrise, sunset] of PUBLISHED_SUN_TIMES) {
    const coords = { latitude, longitude };
    for (const [event, time, direction] of [['sunrise', sunrise, 1], ['sunset', sunset, -1]] as const) {
      const at = new Date(`${date}T${time}:00${offset}`);
      const angle = calculateSolarAngle(at, coords);
      assert.ok(Math.abs(angle - HORIZON_DEG) < 0.5, `${city} ${date} ${event}: got ${angle.toFixed(2)} degrees`);

      const later = calculateSolarAngle(new Date(at.getTime() + TEN_MINUTES), coords);
      assert.ok((later - angle) * direction > 0, `${city} ${date} ${event}: sun moves the wrong way`);
    }
  }
});

test('a June day in San Francisco is light at noon and not at 9 PM', () => {
  const coords = { latitude: 37.77, longitude: -122.42 };
  // timeanddate.com: solar noon at 1:11 PM, 75.7 degrees high
  const solarNoon = calculateSolarAngle(new Date('2026-06-21T13:11:00-07:00'), coords);
  assert.ok(Math.abs(solarNoon - 75.7) < 0.2, `got ${solarNoon}`);

  assert.equal(getSolarPhase(calculateSolarAngle(new Date('2026-06-21T12:00:00-07:00'), coords)), 'daylight');
  assert.equal(getSolarPhase(calculateSolarAngle(new Date('2026-06-21T21:00:00-07:00'), coords)), 'sunrise');
  assert.equal(getSolarPhase(calculateSolarAngle(new Date('2026-06-22T01:00:00-07:00'), coords)), 'night');
});

test('device location comes from its time zone', () => {
  assert.deepEqual(getDeviceCoordinates('America/New_York'), { latitude: 40.7, longitude: -74 });
  assert.deepEqual(getDeviceCoordinates('Australia/Sydney'), { latitude: -33.9, longitude: 151.2 });
  // Devices may still report older names
  assert.deepEqual(getDeviceCoordinates('NZ'), getDeviceCoordinates('Pacific/Auckland'));
  assert.deepEqual(getDeviceCoordinates('Australia/Victoria'), getDeviceCoordinates('Australia/Melbourne'));
  assert.deepEqual(getDeviceCoordinates('Asia/Calcutta'), getDeviceCoordinates('Asia/Kolkata'));

  // Zones merged into another keep their own city
  assert.deepEqual(getDeviceCoordinates('America/Montreal'), { latitude: 45.5, longitude: -73.6 });
  assert.deepEqual(getDeviceCoordinates('America/Yellowknife'), { latitude: 62.5, longitude: -114.4 });
  assert.deepEqual(getDeviceCoordinates('Asia/Kashgar'), { latitude: 39.5, longitude: 76 });

  // A zone with no city falls back to the UTC offset: 15 degrees of longitude per hour
  const now = new Date('2026-06-21T12:00:00Z');
  const standardOffset = Math.max(new Date(2026, 0, 1).getTimezoneOffset(), new Date(2026, 6, 1).getTimezoneOffset());
  assert.equal(getDeviceCoordinates('Etc/Unknown', now).longitude, -standardOffset / 4);
  assert.deepEqual(getDeviceCoordinates('constructor', now), getDeviceCoordinates('Etc/Unknown', now));
});

test('sun position does not depend on the device clock setting', () => {
  // On a UTC machine, mixing up local time and UTC goes unnoticed, so set other zones explicitly.
  const originalZone = process.env.TZ;
  const noon = new Date('2026-06-21T12:00:00-07:00');
  try {
    for (const zone of ['UTC', 'America/Los_Angeles', 'Asia/Kolkata']) {
      process.env.TZ = zone;
      const angle = calculateSolarAngle(noon, { latitude: 37.77, longitude: -122.42 });
      assert.equal(getSolarPhase(angle), 'daylight', `device set to ${zone}: got ${angle.toFixed(1)} degrees`);
    }
  } finally {
    if (originalZone === undefined) delete process.env.TZ;
    else process.env.TZ = originalZone;
  }
});
