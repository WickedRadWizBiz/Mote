/**
 * Solar chronometry and atmospheric color interpolation for Mote.
 * Computes solar coordinates, atmospheric phase, and OKLab-approximated pigment palettes.
 */

import { TIME_ZONE_COORDINATES } from './timeZoneCoordinates';

export type AtmosphericMode = 'daylight' | 'night' | 'dynamic';

export type SolarPhase = 'sunrise' | 'daylight' | 'goldenHour' | 'dusk' | 'night';

export interface SolarPalette {
  mode: AtmosphericMode;
  phase: SolarPhase;
  canvasBg: string; // Background color
  canvasBgGradient: string; // Rich gradient
  inkColor: string; // Primary text color
  inkMuted: string; // Secondary / muted text
  accentColor: string; // Accent color
  sunbeamOpacity: number;
  lightAngleDeg: number;
  contrastWeight: number; // 100 - 900
}

export interface Coordinates {
  latitude: number;
  longitude: number;
}

const DEFAULT_COORDINATES: Coordinates = { latitude: 37.77, longitude: -122.41 };
const J2000_MS = Date.UTC(2000, 0, 1, 12);
const MS_PER_DAY = 86_400_000;
const RAD = Math.PI / 180;

/**
 * Estimates where the device is from its time zone, without asking for location permission.
 * Accurate to the zone's reference city, so the sun can be off by up to an hour or so
 * at the far edges of a wide zone.
 * `timeZone` must be the device's own zone: the fallback reads the device's UTC offset.
 */
export function getDeviceCoordinates(
  timeZone: string | undefined = Intl.DateTimeFormat().resolvedOptions().timeZone,
  now: Date = new Date(),
): Coordinates {
  const known = timeZone && Object.hasOwn(TIME_ZONE_COORDINATES, timeZone) ? TIME_ZONE_COORDINATES[timeZone] : undefined;
  if (known) return { latitude: known[0], longitude: known[1] };

  // Zones without a city (e.g. "UTC"): the standard UTC offset gives the longitude, 15 degrees per hour.
  // It says nothing about latitude, so that stays a fixed northern guess.
  const year = now.getFullYear();
  const standardOffsetMinutes = Math.max(
    new Date(year, 0, 1).getTimezoneOffset(),
    new Date(year, 6, 1).getTimezoneOffset(),
  );
  return { latitude: DEFAULT_COORDINATES.latitude, longitude: -standardOffsetMinutes / 4 };
}

/**
 * Calculates solar elevation angle (-90 to +90 degrees) at an instant and place.
 *
 * Works from the absolute instant (UTC), never the device's wall clock: longitude is
 * measured from Greenwich, so adding it to local time would count the time zone twice.
 * Uses the US Naval Observatory's low-precision solar coordinates, good to a small
 * fraction of a degree. Atmospheric refraction is not included.
 */
export function calculateSolarAngle(date: Date, coords: Coordinates = getDeviceCoordinates()): number {
  const days = (date.getTime() - J2000_MS) / MS_PER_DAY;

  // Sun's position along its yearly path
  const meanAnomaly = (357.529 + 0.98560028 * days) * RAD;
  const meanLongitude = 280.459 + 0.98564736 * days;
  const eclipticLongitude = (meanLongitude + 1.915 * Math.sin(meanAnomaly) + 0.02 * Math.sin(2 * meanAnomaly)) * RAD;
  const obliquity = (23.439 - 0.00000036 * days) * RAD;
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(eclipticLongitude));
  const rightAscension = Math.atan2(Math.cos(obliquity) * Math.sin(eclipticLongitude), Math.cos(eclipticLongitude));

  // Earth's rotation: angle between the local meridian and the sun
  const greenwichSiderealDeg = (18.697374558 + 24.06570982441908 * days) * 15;
  const hourAngle = (greenwichSiderealDeg + coords.longitude) * RAD - rightAscension;

  const latRad = coords.latitude * RAD;
  const sinElevation = Math.sin(latRad) * Math.sin(declination) + Math.cos(latRad) * Math.cos(declination) * Math.cos(hourAngle);
  return Math.asin(Math.max(-1, Math.min(1, sinElevation))) / RAD;
}

/**
 * Determines solar phase from solar angle.
 */
export function getSolarPhase(solarAngle: number): SolarPhase {
  if (solarAngle > 25) return 'daylight';
  if (solarAngle > 8) return 'goldenHour';
  if (solarAngle > -4) return 'dusk';
  if (solarAngle > -12) return 'sunrise';
  return 'night';
}

/**
 * Returns static or interpolated palette based on mode and solar angle.
 */
export function getAtmosphericPalette(mode: AtmosphericMode, solarAngle: number = 45): SolarPalette {
  if (mode === 'daylight') {
    return {
      mode: 'daylight',
      phase: 'daylight',
      canvasBg: '#FAF3EB',
      canvasBgGradient: 'linear-gradient(175deg, #FAF3EB 0%, #F5E6D8 100%)',
      inkColor: '#1E1B18',
      inkMuted: '#685F56',
      accentColor: 'rgba(226, 184, 135, 0.45)',
      sunbeamOpacity: 0.18,
      lightAngleDeg: 135,
      contrastWeight: 400,
    };
  }

  if (mode === 'night') {
    return {
      mode: 'night',
      phase: 'night',
      canvasBg: '#0C0F14',
      canvasBgGradient: 'linear-gradient(180deg, #11151C 0%, #0C0F14 100%)',
      inkColor: '#D8DCE3',
      inkMuted: '#7A8494',
      accentColor: 'rgba(42, 52, 70, 0.65)',
      sunbeamOpacity: 0.08,
      lightAngleDeg: 215,
      contrastWeight: 350,
    };
  }

  // Dynamic Solar Mode interpolation
  const phase = getSolarPhase(solarAngle);
  // Normalized sun position 0 (midnight) to 1 (noon)
  const normSun = Math.max(0, Math.min(1, (solarAngle + 30) / 90));

  if (phase === 'daylight') {
    return {
      mode: 'dynamic',
      phase: 'daylight',
      canvasBg: '#FAF3EB',
      canvasBgGradient: 'linear-gradient(160deg, #FAF3EB 0%, #F4E5D4 100%)',
      inkColor: '#1E1B18',
      inkMuted: '#685F56',
      accentColor: 'rgba(226, 184, 135, 0.35)',
      sunbeamOpacity: 0.18 * normSun,
      lightAngleDeg: 120 + normSun * 30,
      contrastWeight: 420,
    };
  }

  if (phase === 'goldenHour') {
    return {
      mode: 'dynamic',
      phase: 'goldenHour',
      canvasBg: '#F7EDE2',
      canvasBgGradient: 'linear-gradient(145deg, #F9EFE4 0%, #EED5BA 100%)',
      inkColor: '#221915',
      inkMuted: '#785E4F',
      accentColor: 'rgba(235, 168, 92, 0.5)',
      sunbeamOpacity: 0.28,
      lightAngleDeg: 105,
      contrastWeight: 450,
    };
  }

  if (phase === 'dusk' || phase === 'sunrise') {
    return {
      mode: 'dynamic',
      phase,
      canvasBg: '#1B1A24',
      canvasBgGradient: 'linear-gradient(170deg, #261F2C 0%, #161722 100%)',
      inkColor: '#E8E2D8',
      inkMuted: '#968E9C',
      accentColor: 'rgba(196, 130, 110, 0.45)',
      sunbeamOpacity: 0.15,
      lightAngleDeg: 90,
      contrastWeight: 380,
    };
  }

  // Night
  return {
    mode: 'dynamic',
    phase: 'night',
    canvasBg: '#0C0F14',
    canvasBgGradient: 'linear-gradient(180deg, #11151C 0%, #0C0F14 100%)',
    inkColor: '#D8DCE3',
    inkMuted: '#7A8494',
    accentColor: 'rgba(42, 52, 70, 0.55)',
    sunbeamOpacity: 0.06,
    lightAngleDeg: 220,
    contrastWeight: 340,
  };
}
