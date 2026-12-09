// challenges.js — practice challenges available on every season page.
// Each one uses that season's own field, zones and scoring rules.

export const CHALLENGES = [
  {
    id: 'sprint', name: 'Checkpoint sprint', metric: 'time',
    desc: 'Drive through every lime checkpoint ring in order, as fast as you can. Touching field structures adds a 1 s penalty each time.',
  },
  {
    id: 'blitz', name: '60-second scoring blitz', metric: 'points',
    desc: 'One minute of driver control using this season\'s scoring. Score as many points as you can. End-of-period points (parking etc.) are not counted.',
  },
  {
    id: 'auto', name: '30-second autonomous', metric: 'points',
    desc: 'A real 30-second AUTO period with end-of-AUTO scoring (LEAVE, park, etc.). Run one of your saved paths, or drive it yourself for practice.',
  },
  {
    id: 'park', name: 'Precision park', metric: 'time',
    desc: 'Get the whole robot inside the highlighted zone (at least half of it where the zone is narrower than the robot) and come to a full stop. Fastest time wins. You have 20 seconds.',
  },
];

export function challengeById(id) { return CHALLENGES.find(c => c.id === id); }
