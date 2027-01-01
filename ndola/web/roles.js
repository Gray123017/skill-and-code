// The jobs a player can choose. `kind` is the vehicle, as in ../types.blood; the rules are in ../main.blood.
import { ROLE, KIND } from './sim.js';

export const ROLES = [
  {
    id: ROLE.TAXI, kind: KIND.TAXI, paint: 1, title: 'Taxi driver', vehicle: 'taxi', fits: (k) => ![KIND.BUS, KIND.BIKE, KIND.POLICE].includes(k),
    text: 'One passenger at a time, straight to where they want to go. Talk to them and earn a tip.', hello: 'Your first passenger is waiting. Follow the blue line.',
    pick: 'Pick up a passenger at {to}', drop: 'Take your passenger to {to}', next: '',
  },
  {
    id: ROLE.BUS, kind: KIND.BUS, paint: 0, title: 'Bus driver', vehicle: 'minibus', fits: (k) => k === KIND.BUS,
    text: 'Drive a minibus from stop to stop. People get on and off, and everyone pays K12. On time pays more.', hello: 'People are waiting at the next stop. Pull up beside the shelter.',
    pick: 'Drive to {to}', drop: 'Drive to {to}', next: 'Next stop: {to}',
  },
  {
    id: ROLE.BIKE, kind: KIND.BIKE, paint: 0, title: 'Motorbike rider', vehicle: 'motorbike', fits: (k) => k === KIND.BIKE,
    text: 'Deliver parcels across town. Quick and nimble, with little time to spare.', hello: 'A parcel is ready. Follow the blue line.',
    pick: 'Collect a parcel at {to}', drop: 'Deliver the parcel to {to}', next: '',
  },
];
