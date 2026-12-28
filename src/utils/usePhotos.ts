import { useEffect, useMemo, useState } from 'react';
import { getPhoto } from './photoStore';
import { photoId, photoIdsIn } from './pictures';

const urls = new Map<string, string | null>(); // Object URL by photo id, null when the photo is gone

export interface Photos {
  /** What to load for a picture address: null when it is missing, undefined while it is loading. */
  src: (url: string) => string | null | undefined;
  /** Custom properties for pictures inside letters, one per stored photo. */
  cssVariables: Record<string, string>;
}

/** Loads the stored photos that a note mentions. */
export function usePhotos(text: string): Photos {
  const [, setLoaded] = useState(0);
  const ids = [...new Set(photoIdsIn(text))].join(' ');

  useEffect(() => {
    for (const id of ids.split(' ')) {
      if (!id || urls.has(id)) continue;
      getPhoto(id)
        .catch(() => null)
        .then((blob) => {
          if (!urls.get(id)) urls.set(id, blob && URL.createObjectURL(blob));
          setLoaded((count) => count + 1);
        });
    }
  }, [ids]);

  const known = ids.split(' ').map((id) => urls.get(id) ?? '').join(' ');
  const cssVariables = useMemo(
    () => Object.fromEntries(ids.split(' ').filter((id) => urls.get(id)).map((id) => [`--photo-${id}`, `url("${urls.get(id)}")`])),
    [ids, known]
  );

  return {
    src: (url) => {
      const id = photoId(url);
      return id === null ? url : urls.get(id);
    },
    cssVariables,
  };
}

/** A picture address as a CSS image. Stored photos go through a custom property set on the page. */
export function cssImage(url: string): string {
  const id = photoId(url);
  return id === null ? `url("${url.replace(/["\\\n]/g, encodeURIComponent)}")` : `var(--photo-${id}, none)`;
}
