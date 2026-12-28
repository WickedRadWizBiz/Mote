import { useEffect, useState } from 'react';

/** Height of the phone's keyboard, which covers the bottom of the page without resizing it. */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);

  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const measure = () => {
      // Zooming in makes the visible part smaller as well
      const hidden = window.innerHeight - view.offsetTop - view.height * view.scale;
      setInset(hidden > 80 ? Math.round(hidden) : 0);
    };
    view.addEventListener('resize', measure);
    view.addEventListener('scroll', measure);
    return () => {
      view.removeEventListener('resize', measure);
      view.removeEventListener('scroll', measure);
    };
  }, []);

  return inset;
}
