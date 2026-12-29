// Paint, nails and general fixings.
import { EstimateAnswers, Geometry } from './geometry';
import { LineSpec, SECTION } from './line';

export function finishLines(a: EstimateAnswers, g: Geometry): LineSpec[] {
  const S = SECTION.finishes;
  const interior = g.extNet + 2 * g.intNet + (a.ceiling ? g.area : 0);
  return [
    { key: 'paint-interior', section: S, name: 'Interior paint', spec: 'Emulsion paint, two coats', qty: (interior * 2) / 10, unit: 'l', waste: 5, formula: `${interior.toFixed(0)} m2 of walls and ceilings x 2 coats / 10 m2 per litre` },
    { key: 'paint-primer', section: S, name: 'Primer or sealer', spec: 'Alkali-resistant primer (masonry) or drywall primer', qty: interior / 10, unit: 'l', waste: 5, formula: 'One coat over the same area / 10 m2 per litre' },
    { key: 'paint-exterior', section: S, name: 'Exterior paint', spec: 'Weather-resistant exterior paint, two coats', qty: (g.extNet * 2) / 8, unit: 'l', waste: 5, formula: `${g.extNet.toFixed(0)} m2 of outer walls x 2 coats / 8 m2 per litre` },
  ];
}

export function generalLines(a: EstimateAnswers, g: Geometry): LineSpec[] {
  const S = SECTION.general;
  const timber = a.walls === 'timber';
  return [
    { key: 'nails', section: S, name: timber ? 'Framing nails' : 'Nails', spec: timber ? 'Common framing nails 75 to 90 mm' : 'Assorted wire nails, 50 to 100 mm', qty: timber ? (g.extNet + g.intNet) * 0.12 : g.area * 0.06, unit: 'kg', waste: 5, formula: timber ? '0.12 kg per m2 of framed wall' : '0.06 kg per m2 of floor area (doors, formwork, roof timber)' },
  ];
}
