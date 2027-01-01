// The passenger: what they say, what you can answer, and how happy they get. A happy passenger adds
// a tip. No page or sound in here, so ../tools/route_test.mjs can ride along.
const NAMES = ['Mutale', 'Chanda', 'Bwalya', 'Mwila', 'Natasha', 'Kelvin', 'Mapalo', 'Chileshe', 'Precious', 'Joseph', 'Musonda', 'Thandiwe'];
const HELLO = ['Mulishani? Thanks for stopping.', 'Hello! I am going to {to}, please.', 'At last, a free car. {to}, please.', 'Good to see you. Do you know the way to {to}?'];
// A question, then two answers: [what you say, what they say back, how it changes their mood].
const TALK = [
  ['Were you born here in Ndola?', ['Yes, born and raised', 'A true Copperbelt driver! I am in good hands.', 0.15], ['No, I moved here', 'Then welcome. You already drive like one of us.', 0.1]],
  ['Is business good today?', ['Very good, thank you', 'I am glad. Hard work pays.', 0.1], ['Slow, until you came', 'Ha! Then I must tip you well.', 0.15]],
  ['Do you like football?', ['I never miss a match', 'Me too! We must watch the next one.', 0.15], ['Not really', 'No? We will change that one day.', 0.02]],
  ['What should I eat tonight?', ['Nshima and fresh bream', 'Now I am hungry. Good choice.', 0.15], ['Chicken and chips', 'Quick and easy. I like it.', 0.1]],
  ['Shall we take it easy, or are we in a hurry?', ['Relax, I drive smoothly', 'Good. I want to arrive in one piece.', 0.1], ['Hold on tight!', 'Eish! Just mind the potholes.', 0.05]],
  ['The jacarandas are lovely, are they not?', ['The best in Zambia', 'I say the same to everyone.', 0.12], ['I only watch the road', 'That is why I feel safe with you.', 0.12]],
];
const SONG = ['Could you put on {station}? Press R.', 'I love {station}. Can you find it? Press R.'];
const CRASH = ['Eish! Careful!', 'My neck! Slow down, please.', 'Is this car insured?', 'Ah! Watch the road!'];
const FAST = ['You are flying! Please slow down.', 'This is a street, not a race track!'];
const HURRY = ['We are running late. Can you go a bit faster?'];
const BYE = ['Natotela sana! Go well.', 'Thank you, my friend. Drive safely.', 'That was a good ride. Thank you!'];

export class Passenger {
  /** `stations` are the radio names, without "off". */
  constructor(stations, random = Math.random) { this.stations = stations; this.random = random; this.name = ''; this.aboard = false; this.line = null; this.mood = 0.5; this.lines = 0; }

  pick(list) { return list[Math.floor(this.random() * list.length)]; }

  say(text, seconds = 5, answers = null) { this.line = { text, left: seconds, answers, id: ++this.lines }; }

  board(to, station) {
    this.aboard = true; this.name = this.pick(NAMES); this.to = to; this.mood = 0.5; this.t = 0; this.calm = 0; this.hurried = false; this.wish = -1;
    this.plan = [...TALK].map((q) => [this.random(), q]).sort((a, b) => a[0] - b[0]).map(([, q]) => q).slice(0, 3);
    this.nextTalk = 9; this.songAt = 24; this.station = station; this.say(this.pick(HELLO).replace('{to}', to), 6);
  }

  leave() { this.aboard = false; this.line = null; }

  /** Ends the ride. Returns the tip for a fare of `fare`. */
  arrive(fare) { const tip = Math.max(0, Math.round((this.mood - 0.5) * fare * 0.6)); this.aboard = false; this.say(this.mood < 0.35 ? 'I think I will walk next time.' : this.pick(BYE), 5); return tip; }

  feel(change) { this.mood = Math.max(0, Math.min(1, this.mood + change)); }

  answer(i) {
    const a = this.line?.answers?.[i]; if (!a) return false;
    this.feel(a[2]); this.say(a[1], 5); this.nextTalk = this.t + 16; return true;
  }

  /** `ride`: { kmh, crash (how hard), station (index), left (seconds), moving }. */
  update(dt, ride) {
    if (this.line && (this.line.left -= dt) <= 0) this.line = null;
    if (!this.aboard) return;
    this.t += dt; this.calm -= dt;
    if (ride.crash > 2 && this.calm <= 0) { this.feel(-0.12); this.calm = 7; this.say(this.pick(CRASH), 4); return; }
    if (this.wish >= 0 && ride.station === this.wish) { this.wish = -1; this.feel(0.2); this.say('Yes! Turn it up, this is my song.', 4); return; }
    if (this.line) return;
    if (ride.kmh > 105 && this.calm <= 0) { this.feel(-0.05); this.calm = 14; this.say(this.pick(FAST), 4); return; }
    if (ride.left < 25 && !this.hurried) { this.hurried = true; this.say(this.pick(HURRY), 4); return; }
    if (this.songAt && this.t > this.songAt) { this.songAt = 0; const other = this.stations.map((_, i) => i).filter((i) => i !== ride.station); this.wish = this.pick(other); this.say(this.pick(SONG).replace('{station}', this.stations[this.wish]), 7); this.nextTalk = Math.max(this.nextTalk, this.t + 14); return; }
    if (this.t > this.nextTalk && this.plan.length) { const [q, a, b] = this.plan.shift(); this.say(q, 11, [a, b]); this.nextTalk = this.t + 24; }
  }
}
