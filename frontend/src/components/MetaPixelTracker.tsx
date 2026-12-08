// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { trackMetaEvent } from '../services/metaPixel';

export default function MetaPixelTracker() {
  const location = useLocation();

  useEffect(() => {
    if (location.pathname.startsWith('/admin') || location.pathname.startsWith('/app')) return;
    void trackMetaEvent('PageView');
  }, [location.pathname, location.search]);

  return null;
}
