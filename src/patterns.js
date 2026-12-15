// Each character is one step. X = accent, x = normal, o = soft (ghost), . = rest.
// stick: play the snare part as a cross-stick.
// stepsPerBeat: 4 = sixteenth notes, 3 = triplets (shuffle feel).
export const GENRES = [
  // The default: bass drum on 1 and 3, snare on 2 and 4.
  { id: 'basic',   name: 'Basic',   beats: 4, stepsPerBeat: 4, kick: 'X.......X.......', snare: '....X.......X...' },
  { id: 'rock',    name: 'Rock',    beats: 4, stepsPerBeat: 4, kick: 'X.......X.x.....', snare: '....X.......X...' },
  { id: 'pop',     name: 'Pop',     beats: 4, stepsPerBeat: 4, kick: 'X.....x.X.......', snare: '....X.......X...' },
  { id: 'ballad',  name: 'Ballad',  beats: 4, stepsPerBeat: 4, kick: 'X.............x.', snare: '........X.......', stick: true },
  { id: 'folk',    name: 'Folk',    beats: 4, stepsPerBeat: 4, kick: 'X.......x.......', snare: '....x.......x.o.' },
  { id: 'country', name: 'Country', beats: 4, stepsPerBeat: 4, kick: 'X...x...X...x...', snare: 'o.X.o.X.o.X.o.Xo' },
  { id: 'blues',   name: 'Blues',   beats: 4, stepsPerBeat: 3, kick: 'X.....X.x...', snare: '...X.....X..' },
  { id: 'reggae',  name: 'Reggae',  beats: 4, stepsPerBeat: 4, kick: '........X.......', snare: '........X.....o.' },
  { id: 'funk',    name: 'Funk',    beats: 4, stepsPerBeat: 4, kick: 'X.x.......X..x..', snare: '....X..o.o..X..o' },
  { id: 'latin',   name: 'Bossa',   beats: 4, stepsPerBeat: 4, kick: 'X..xx..xX..xx..x', snare: 'x..x..x...x..x..', stick: true },
  { id: 'waltz',   name: 'Waltz',   beats: 3, stepsPerBeat: 4, kick: 'X...........', snare: '....x...x...' },
];

const LEVELS = { X: 1, x: 0.75, o: 0.3, '.': 0 };
export const level = (genre, drum, step) => LEVELS[genre[drum][step]];
export const stepsPerBar = (genre) => genre.beats * genre.stepsPerBeat;
