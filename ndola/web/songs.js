// The songs of the radio: recordings by real musicians, under licences that let a game play them.
// The licences ask for the title, the maker and the licence to be shown: see credits() in radio.js.
export const LICENCES = { 'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/' };

const km = (file, title) => ({ file: `${file}.mp3`, title, by: 'Kevin MacLeod', from: 'https://incompetech.com/', licence: 'CC BY 4.0' });

export const CHANNELS = [
  {
    name: 'Masala Beats',
    songs: [
      km('tafi-maradi', 'Tafi Maradi'), km('kumasi-groove', 'Kumasi Groove'), km('zanzibar', 'Zanzibar'), km('dubakupado', 'Dubakupado'),
      km('allada', 'Allada'), km('bumba-crossing', 'Bumba Crossing'), km('savannah-sketch', 'Savannah (Sketch)'), km('digya', 'Digya'),
    ],
  },
  { name: 'Kafubu Drive', songs: [km('paradise-found', 'Paradise Found'), km('newer-wave', 'Newer Wave'), km('loopster', 'Loopster'), km('motivator', 'Motivator')] },
  { name: 'Copperbelt FM', songs: [km('nonstop', 'Nonstop'), km('delightful-d', 'Delightful D'), km('neon-laser-horizon', 'Neon Laser Horizon')] },
  { name: 'Evening Radio', songs: [km('angel-share', 'Angel Share'), km('chill-wave', 'Chill Wave'), km('late-night-radio', 'Late Night Radio')] },
];
