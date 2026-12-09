// season-list.js — the seasons shown in the main menu and the in-game pause menu.
// To add a future season: create js/seasons/<id>.js and seasons/<id>.html, then add it here.
// capacity = possession limit from that season's manual (used for Robot setup warnings).
export const SEASONS = [
  { id: 'biobuzz', name: 'BIOBUZZ', year: '2026–27', tag: 'Current season', capacity: 4 },
  { id: 'decode', name: 'DECODE', year: '2025–26', capacity: 3 },
  { id: 'into-the-deep', name: 'INTO THE DEEP', year: '2024–25', capacity: 1 },
  { id: 'centerstage', name: 'CENTERSTAGE', year: '2023–24', capacity: 2 },
];
