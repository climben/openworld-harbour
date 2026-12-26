// Saltmere, the world of THE AMBER ROAD: every constant, colour, place name and tuning
// number lives here, so the simulation and the renderer can never disagree about a fact.
//
// The world is one continuous map of 4800 x 3200 metres. Districts are painted regions of it,
// the road network is a graph of named nodes joined by roads, and the landmarks are the
// hand-placed buildings the player is sent to. Nothing here touches the browser or the clock.

export const FIELD = { width: 1280, height: 720 };
export const WORLD = { width: 4800, height: 3200 };

/** The simulation's fixed step: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
export const MAX_FRAME = 0.25;

export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", sans-serif';

export const PALETTE = {
  void: '#0b0e11',
  panel: 'rgba(13,17,21,0.86)',
  panelEdge: 'rgba(233,220,192,0.20)',
  panelEdgeBright: 'rgba(233,220,192,0.42)',
  text: '#f4eee2',
  muted: '#a7a091',
  gold: '#f0b64a',
  goldDim: 'rgba(240,182,74,0.30)',
  green: '#7cd081',
  red: '#e2634f',
  blue: '#6fb6d4',
  road: '#8f8a78',
  roadEdge: '#605c50',
  roadDash: '#d2c9aa',
  water: '#17323f',
  waterDeep: '#0f232e',
  waterLine: '#2b6076',
  shadow: 'rgba(0,0,0,0.32)',
};

/** The sea: a polygon off the north-west shore, the harbour water of Harbourmend. */
export const SEA = [[0, 0], [1180, 0], [900, 300], [640, 470], [300, 520], [0, 300]];

/** The Withe: the river that splits Saltmere in two. The Span Bridge is the only crossing. */
export const RIVER = [
  [3380, -80], [3080, 420], [2860, 900], [2620, 1300], [2320, 1700],
  [2120, 2150], [2000, 2600], [1960, 3000], [1940, 3260],
];
export const RIVER_HALF = 92;

/** Districts: painted ground, building colour and how crowded each one is. */
export const DISTRICTS = [
  { id: 'harbour', name: 'Harbourmend', x: 0, y: 0, w: 1700, h: 1500 },
  { id: 'lowfield', name: 'Lowfield', x: 1700, y: 0, w: 1300, h: 1500 },
  { id: 'kiln', name: 'Kiln Row', x: 3000, y: 0, w: 1800, h: 1500 },
  { id: 'grove', name: 'Rushgrove', x: 0, y: 1500, w: 1700, h: 1700 },
  { id: 'pan', name: 'The Pan', x: 1700, y: 1500, w: 1300, h: 1700 },
  { id: 'cairn', name: 'Cairn Heights', x: 3000, y: 1500, w: 1800, h: 1700 },
];

export const DISTRICT_STYLE = {
  harbour: { ground: '#33474e', wall: '#3d5560', roof: '#628795', accent: '#7fabb7', density: 0.44, hMin: 22, hMax: 58, kinds: ['warehouse', 'house', 'shed', 'crane'] },
  kiln: { ground: '#4b3b31', wall: '#5b473b', roof: '#8c5d43', accent: '#cb7c4c', density: 0.42, hMin: 26, hMax: 68, kinds: ['kiln', 'house', 'stack', 'house'] },
  pan: { ground: '#57584f', wall: '#606157', roof: '#9c9e8c', accent: '#dbd4ba', density: 0.20, hMin: 16, hMax: 44, kinds: ['tank', 'house', 'store'] },
  grove: { ground: '#304634', wall: '#364a30', roof: '#4e6d44', accent: '#78ac64', density: 0.27, hMin: 14, hMax: 34, kinds: ['cottage', 'cottage', 'glass'] },
  cairn: { ground: '#3b3848', wall: '#423e53', roof: '#605a7a', accent: '#948cb8', density: 0.24, hMin: 18, hMax: 50, kinds: ['house', 'house', 'rockhouse'] },
  lowfield: { ground: '#46443a', wall: '#4d4b40', roof: '#7f7b64', accent: '#aba374', density: 0.28, hMin: 14, hMax: 30, kinds: ['house', 'shed'] },
  heath: { ground: '#45443b', wall: '#4b4a40', roof: '#7a7660', accent: '#aaa374', density: 0.06, hMin: 12, hMax: 24, kinds: ['house', 'shrine'] },
};

/** The named places the player can see, visit and be sent to. */
export const LANDMARKS = [
  { id: 'market', name: 'Gullmarket', kind: 'market', x: 760, y: 780, tag: 'stalls' },
  { id: 'beacon', name: 'Lume Beacon', kind: 'lighthouse', x: 300, y: 1120, tag: 'lighthouse' },
  { id: 'refinery', name: 'Cinder Refinery', kind: 'refinery', x: 2800, y: 2350, tag: 'refinery' },
  { id: 'tower', name: 'Voices Tower', kind: 'tower', x: 4150, y: 1750, tag: 'radio tower' },
  { id: 'bridge', name: 'Span Bridge', kind: 'bridge', x: 2620, y: 1300, tag: 'bridge' },
  { id: 'kiln', name: 'Glasskiln', kind: 'kiln', x: 950, y: 2450, tag: 'glassworks' },
  { id: 'gate', name: 'Salt Gate', kind: 'gate', x: 1350, y: 2700, tag: 'gateway' },
];

/** The quest chain: three errands that carry the player across the whole of Saltmere. */
export const QUESTS = [
  {
    id: 'ledger',
    title: 'Take the Tide Ledger',
    place: 'market',
    detail: 'Collect the ledger from the Gullmarket stalls',
    done: 'Tide Ledger taken',
  },
  {
    id: 'transmit',
    title: 'Send the ledger up the Voices Tower',
    place: 'tower',
    detail: 'Transmit the ledger from the Voices Tower',
    done: 'Ledger transmitted',
  },
  {
    id: 'light',
    title: 'Light the Lume Beacon',
    place: 'beacon',
    detail: 'Light the beacon so the coasters can come in',
    done: 'The Lume Beacon is lit',
  },
];

/** The road network of Saltmere: named nodes and the roads between them. */
export const ROAD_NODES = {
  dock: [470, 560],
  market: [760, 780],
  beacon: [300, 1120],
  quay: [1400, 620],
  grove: [640, 1900],
  glasskiln: [950, 2450],
  saltgate: [1350, 2700],
  westford: [1950, 1950],
  bridge: [2620, 1300],
  mill: [2750, 1500],
  ridge: [3250, 1700],
  tower: [4150, 1750],
  crown: [3750, 2600],
  refinery: [2800, 2350],
  kilnrow: [3400, 760],
  stacks: [4400, 540],
};

export const ROAD_EDGES = [
  ['dock', 'market'], ['dock', 'beacon'], ['dock', 'quay'], ['market', 'quay'],
  ['market', 'beacon'], ['market', 'grove'], ['grove', 'glasskiln'], ['glasskiln', 'saltgate'],
  ['saltgate', 'westford'], ['quay', 'bridge'], ['bridge', 'mill'], ['mill', 'ridge'],
  ['mill', 'kilnrow'], ['mill', 'refinery'], ['ridge', 'tower'], ['ridge', 'crown'],
  ['ridge', 'refinery'], ['crown', 'tower'], ['crown', 'refinery'], ['kilnrow', 'stacks'],
  ['stacks', 'tower'],
];

export const ROAD_WIDTH = 46;

/** On foot. */
export const PLAYER = {
  radius: 13,
  walk: 176,
  run: 282,
  accel: 1100,
  friction: 9,
  turn: 12,
};

/** The Saltrunner: a steam hauler with a canvas roof. It is slower to start and turns wide. */
export const VEHICLE = {
  radius: 25,
  maxSpeed: 352,
  accel: 260,
  brake: 420,
  drag: 1.05,
  turn: 2.5,
  turnGrip: 0.45,
  name: 'the Saltrunner',
};

/** How close the player must be to act, to board, and to finish an errand. */
export const REACH = {
  interact: 92,
  board: 86,
  dwell: 0.9,
};

/** The camera. */
export const CAMERA = {
  zoom: 1.25,
  minZoom: 0.3,
  maxZoom: 2.1,
  overviewZoom: 0.45,
  follow: 0.12,
};

/** How the world is generated. */
export const GEN = {
  cell: 116,
  margin: 26,
  roadClear: 54,
  landmarkClear: 170,
  treeChance: 0.55,
  propChance: 0.35,
};
