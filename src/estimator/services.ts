// Doors, windows, plumbing and electrical.
import { EstimateAnswers, Geometry, Quality } from './geometry';
import { LineSpec, SECTION } from './line';

const GRADE: Record<Quality, string> = { basic: 'basic grade', standard: 'standard grade', premium: 'premium grade' };

export function openingLines(a: EstimateAnswers, g: Geometry): LineSpec[] {
  const S = SECTION.openings;
  const q = GRADE[a.quality];
  const timber = a.walls === 'timber';
  return [
    { key: 'door-external', section: S, name: 'External doors', spec: `${timber ? 'Insulated steel or solid-core' : 'Solid timber or steel security'} door with frame, ${q}`, qty: g.doorsExternal, unit: 'each', waste: 0, formula: 'Front and back door' },
    { key: 'door-internal', section: S, name: 'Internal doors', spec: `Flush or panel door with frame, ${q}`, qty: g.doorsInternal, unit: 'each', waste: 0, formula: 'One door per bedroom and bathroom, plus one for the kitchen or store' },
    { key: 'door-hardware', section: S, name: 'Door hinges, locks and handles', spec: 'Complete set per door', qty: g.doorsExternal + g.doorsInternal, unit: 'each', waste: 0, formula: 'One set per door' },
    { key: 'window', section: S, name: 'Windows', spec: `${timber ? 'Double-glazed vinyl or timber' : 'Aluminium or uPVC'} window, about 1.2 x 1.2 m, ${q}`, qty: g.windows, unit: 'each', waste: 0, formula: 'Bedrooms + bathrooms + living room + kitchen' },
  ];
}

export function plumbingLines(a: EstimateAnswers, g: Geometry, needsTank: boolean): LineSpec[] {
  const S = SECTION.plumbing;
  const b = g.bathrooms;
  const points = b * 4 + 3;
  const supply = points * 6;
  const pex = a.walls === 'timber';
  const lines: LineSpec[] = [
    { key: 'wc', section: S, name: 'Toilets (WC)', spec: 'Close-coupled toilet with seat and cistern', qty: b, unit: 'each', waste: 0, formula: 'One per bathroom' },
    { key: 'washbasin', section: S, name: 'Hand wash basins with taps', spec: 'Ceramic basin with mixer tap', qty: b, unit: 'each', waste: 0, formula: 'One per bathroom' },
    { key: 'shower', section: S, name: 'Showers', spec: 'Shower set (tray or enclosure, mixer and head)', qty: b, unit: 'each', waste: 0, formula: 'One per bathroom' },
    { key: 'kitchen-sink', section: S, name: 'Kitchen sink with tap', spec: 'Stainless steel sink and mixer tap', qty: 1, unit: 'each', waste: 0, formula: 'One kitchen' },
    { key: 'supply-pipe', section: S, name: 'Water supply pipes', spec: pex ? 'PEX pipe 20 mm' : 'PPR or PVC-U pipe 20 mm (hot and cold)', qty: supply, unit: 'm', waste: 5, formula: `${points} water points x 6 m of pipe each` },
    { key: 'waste-pipe-50', section: S, name: 'Waste pipes (basins, showers, sinks)', spec: 'PVC waste pipe 50 mm', qty: b * 6 + 6, unit: 'm', waste: 5, formula: '6 m per bathroom plus 6 m for the kitchen' },
    { key: 'soil-pipe-110', section: S, name: 'Soil and drain pipes', spec: 'PVC soil pipe 110 mm', qty: b * 6 + 10, unit: 'm', waste: 5, formula: '6 m per bathroom plus 10 m to the sewer or septic tank' },
    { key: 'pipe-fittings', section: S, name: 'Pipe fittings and valves', spec: 'Elbows, tees, couplings, stop-cocks (assorted)', qty: supply * 0.6, unit: 'each', waste: 5, formula: 'About 0.6 fittings per metre of supply pipe' },
  ];
  if (needsTank) lines.push({ key: 'water-tank', section: S, name: 'Water storage tank', spec: '1,000 litre plastic tank with float valve', qty: 1, unit: 'each', waste: 0, formula: 'One tank, for places where the water supply is not constant' });
  return lines;
}

export function electricalLines(a: EstimateAnswers, g: Geometry): LineSpec[] {
  const S = SECTION.electrical;
  const lightCable = g.lights * 10;
  const socketCable = g.sockets * 9;
  const circuits = Math.ceil(4 + g.storeys * 2 + g.bedrooms / 2);
  const masonry = a.walls !== 'timber';
  const lines: LineSpec[] = [
    { key: 'cable-1-5', section: S, name: 'Cable for lights', spec: 'Copper cable 1.5 mm2, twin and earth', qty: lightCable, unit: 'm', waste: 10, formula: `${g.lights} light points x 10 m` },
    { key: 'cable-2-5', section: S, name: 'Cable for sockets', spec: 'Copper cable 2.5 mm2, twin and earth', qty: socketCable, unit: 'm', waste: 10, formula: `${g.sockets} sockets x 9 m` },
    { key: 'cable-6', section: S, name: 'Main supply cable', spec: 'Copper cable 6 mm2 for cooker, water heater and main feed', qty: 25 + 10 * g.storeys, unit: 'm', waste: 10, formula: '25 m plus 10 m per floor' },
    { key: 'distribution-board', section: S, name: 'Distribution board', spec: 'Consumer unit with main switch and earth leakage protection', qty: 1, unit: 'each', waste: 0, formula: 'One per building' },
    { key: 'circuit-breaker', section: S, name: 'Circuit breakers', spec: 'Miniature circuit breakers, 6 to 40 A', qty: circuits, unit: 'each', waste: 0, formula: `${circuits} circuits (lights, sockets, cooker, water heater)` },
    { key: 'light-fitting', section: S, name: 'Light fittings', spec: 'Ceiling or wall light fitting', qty: g.lights, unit: 'each', waste: 0, formula: `${g.lights} light points` },
    { key: 'light-bulb', section: S, name: 'Light bulbs', spec: 'LED bulb, 9 to 12 W', qty: g.lights, unit: 'each', waste: 10, formula: 'One bulb per light point' },
    { key: 'light-switch', section: S, name: 'Light switches', spec: 'One-gang or two-gang switch', qty: Math.ceil(g.lights * 0.75), unit: 'each', waste: 0, formula: 'About 3 switches for every 4 lights' },
    { key: 'socket-outlet', section: S, name: 'Socket outlets', spec: 'Double socket outlet', qty: g.sockets, unit: 'each', waste: 0, formula: `${g.sockets} sockets` },
    { key: 'electrical-box', section: S, name: 'Back boxes and junction boxes', spec: 'Plastic or steel box', qty: g.lights + g.sockets + Math.ceil(g.lights * 0.75), unit: 'each', waste: 5, formula: 'One per light, socket and switch' },
    { key: 'earth-rod', section: S, name: 'Earthing rod and cable', spec: 'Copper-clad earth rod with clamp and cable', qty: 1, unit: 'each', waste: 0, formula: 'One earthing set' },
  ];
  lines.push(masonry
    ? { key: 'conduit', section: S, name: 'Electrical conduit', spec: 'PVC conduit 20 mm, for cables inside walls and slabs', qty: (lightCable + socketCable) * 0.6, unit: 'm', waste: 10, formula: '60% of the cable length runs in conduit' }
    : { key: 'cable-clips', section: S, name: 'Cable clips and staples', spec: 'Plastic cable clips', qty: Math.ceil((lightCable + socketCable) / 0.4 / 100) * 100, unit: 'each', waste: 5, formula: 'One clip every 0.4 m of cable, in packs of 100' });
  return lines;
}
