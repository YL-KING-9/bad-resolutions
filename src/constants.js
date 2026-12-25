export const BRAND = 'Bad Resolutions';
export const UNLOCK_YEAR = 2027;
export const UNLOCK_MONTH = 1;
export const UNLOCK_DAY = 1;
export const DEFAULT_TIMEZONE = 'Asia/Kolkata';
export const SLUG_REGEX = /^[a-z0-9_-]{3,24}$/;
export const MAX_TOTAL_NOTES = 120;
export const FRIENDS_LIMIT = 8;
export const MAX_MAGNETS = 24;

export const BACKDROPS = [
  {
    id: 'snowy-night',
    name: 'Snowy night',
    blurb: 'Moonlit pines & a cabin',
    file: '/backdrops/snowy-night.svg',
  },
  {
    id: 'cozy-cabin',
    name: 'Cozy cabin',
    blurb: 'Fairy lights & warm windows',
    file: '/backdrops/cozy-cabin.svg',
  },
  {
    id: 'aurora',
    name: 'Aurora',
    blurb: 'Northern lights over the pines',
    file: '/backdrops/aurora.svg',
  },
  {
    id: 'candy-cane',
    name: 'Candy lane',
    blurb: 'Peppermint swirls & snow',
    file: '/backdrops/candy-cane.svg',
  },
];

export const FRIDGE_COLORS = [
  {
    id: 'mint-pastel',
    name: 'Mint',
    light: '#e3faf3',
    base: '#b3e8d8',
    mid: '#c9f0e4',
    dark: '#69b9a4',
    deep: '#2f7767',
    handleLight: '#fbfffe',
    handleDark: '#7ba79c',
  },
  {
    id: 'cherry-red',
    name: 'Cherry',
    light: '#ffb9b4',
    base: '#e86368',
    mid: '#f08683',
    dark: '#a83b43',
    deep: '#651f28',
    handleLight: '#fff7f3',
    handleDark: '#8a5e5a',
  },
  {
    id: 'buttercream',
    name: 'Buttercream',
    light: '#fff4d2',
    base: '#f5dd9e',
    mid: '#fae9bd',
    dark: '#d2ab59',
    deep: '#8d6a25',
    handleLight: '#fffdf5',
    handleDark: '#a08a5f',
  },
  {
    id: 'sky-blue',
    name: 'Sky',
    light: '#e6f5ff',
    base: '#acd5f2',
    mid: '#c5e2f8',
    dark: '#619fca',
    deep: '#2f6087',
    handleLight: '#fbfeff',
    handleDark: '#7095b1',
  },
  {
    id: 'lavender',
    name: 'Lavender',
    light: '#f2ebff',
    base: '#cabbee',
    mid: '#dcd2f7',
    dark: '#8e78c6',
    deep: '#554389',
    handleLight: '#fffcff',
    handleDark: '#8b7ca8',
  },
  {
    id: 'midnight',
    name: 'Midnight',
    light: '#8a9ac7',
    base: '#4d5e8b',
    mid: '#5d6f9d',
    dark: '#222d50',
    deep: '#0e152a',
    handleLight: '#eef2ff',
    handleDark: '#5a678a',
  },
];

export const MAGNETS = [
  { type: 'snowflake', name: 'Snowflake' },
  { type: 'gingerbread', name: 'Gingerbread' },
  { type: 'candy-cane', name: 'Candy cane' },
  { type: 'star', name: 'Gold star' },
  { type: 'tree', name: 'Pine tree' },
  { type: 'bell', name: 'Jingle bell' },
  { type: 'gift', name: 'Gift box' },
  { type: 'holly', name: 'Holly' },
  { type: 'santa-hat', name: 'Santa hat' },
  { type: 'reindeer', name: 'Reindeer' },
  { type: 'mitten', name: 'Mitten' },
  { type: 'letter-a', name: 'Letter A' },
];

export const MAGNET_TYPES = MAGNETS.map((m) => m.type);

/** Preferred top-left positions (percent of fridge) for newly added magnets. */
export const MAGNET_SLOTS = [
  { x: 2, y: 2.2 },
  { x: 89, y: 2.2 },
  { x: 2, y: 12.5 },
  { x: 89, y: 12.5 },
  { x: 89, y: 27 },
  { x: 2, y: 28 },
  { x: 89, y: 46 },
  { x: 2, y: 47 },
  { x: 89, y: 66 },
  { x: 2, y: 67 },
  { x: 89, y: 86 },
  { x: 2, y: 87 },
  { x: 43, y: 0.8 },
  { x: 43, y: 92 },
];

export const NOTE_COLORS = [
  { id: 'butter', name: 'Butter yellow', value: '#FFF59D' },
  { id: 'rose', name: 'Rose petal', value: '#FFC9D8' },
  { id: 'mint', name: 'Fresh mint', value: '#C8F2DC' },
  { id: 'sky', name: 'Sky blue', value: '#C9E3FF' },
  { id: 'peach', name: 'Peach', value: '#FFD8B5' },
  { id: 'lilac', name: 'Lilac', value: '#E5D4FF' },
];

export const NOTE_COLOR_VALUES = NOTE_COLORS.map((c) => c.value);

export const FAVORITE_TIMEZONES = [
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Karachi',
  'Asia/Dhaka',
  'Asia/Kathmandu',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Toronto',
  'America/Sao_Paulo',
  'Australia/Sydney',
  'Pacific/Auckland',
  'UTC',
];

export const TZ_ABBR = {
  'Asia/Kolkata': 'IST',
  'Asia/Dubai': 'GST',
  'Asia/Karachi': 'PKT',
  'Asia/Dhaka': 'BST',
  'Asia/Kathmandu': 'NPT',
  'Asia/Singapore': 'SGT',
  'Asia/Tokyo': 'JST',
  'Europe/London': 'GMT',
  'Europe/Paris': 'CET',
  'Europe/Berlin': 'CET',
  'America/New_York': 'EST',
  'America/Chicago': 'CST',
  'America/Denver': 'MST',
  'America/Los_Angeles': 'PST',
  'America/Toronto': 'EST',
  'America/Sao_Paulo': 'BRT',
  'Australia/Sydney': 'AEDT',
  'Pacific/Auckland': 'NZDT',
  UTC: 'UTC',
};

export const NOTE_BODY_MAX = 280;
export const AUTHOR_MAX = 40;
export const DISPLAY_NAME_MAX = 40;
export const DEMO_STORAGE_KEY = 'bad-resolutions-demo-v2';
export const DEMO_SESSION_KEY = 'bad-resolutions-demo-session-v2';
export const SOUND_STORAGE_KEY = 'bad-resolutions-sound';
