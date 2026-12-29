import React from 'react';
import { SolarPalette } from '../utils/solarMath';
import { SWATCHES, isDarkPage, swatch } from '../utils/styles';
import { Photos } from '../utils/usePhotos';

export const pageTheme = (palette: SolarPalette) => (isDarkPage(palette) ? 'night' : 'day');

/** The colors and photos of a page as custom properties. Copies of a page take over those around them. */
export function pageVariables(palette: SolarPalette, photos: Photos): React.CSSProperties {
  const isNight = palette.mode === 'night';
  return {
    ...Object.fromEntries(SWATCHES.map((name) => [`--swatch-${name}`, swatch(name, palette)])),
    ...photos.cssVariables,
    '--page': palette.canvasBg,
    '--canvas': palette.canvasBg,
    '--drop-cap-color': isNight ? '#A2B1C6' : '#996C42',
    '--title-behind': isNight ? 'rgba(216, 220, 227, 0.45)' : 'rgba(30, 27, 24, 0.35)',
    '--mask-card': isNight ? '#181E29' : '#EDE2D4',
  } as React.CSSProperties;
}
