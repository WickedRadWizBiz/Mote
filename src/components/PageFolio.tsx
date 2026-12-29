/** The page number and the running title in the bottom margin. They are not part of the text. */

import React from 'react';
import { FOLIO, Folio } from '../utils/folios';
import { PAGE } from '../utils/pageFlow';

export const PageFolio: React.FC<{ folio: Folio; index: number }> = ({ folio: { page, side, hasNumber, title }, index }) => (
  <div data-folio={side} aria-hidden="true" className="page-folio" style={{ left: index * PAGE.width, width: PAGE.width, top: FOLIO.top, height: FOLIO.height, padding: `0 ${PAGE.side}px` }}>
    {hasNumber && <span className="folio-number">{page}</span>}
    {title && <span className="folio-title">{title}</span>}
  </div>
);
