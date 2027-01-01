// Every control, in one place. The key guide on screen is made from this list, and
// ../tools/route_test.mjs fails when game.js listens to a key that is not in it.
export const GUIDE = [
  { title: 'Driving', keys: [
    { caps: ['W', '↑'], codes: ['KeyW', 'ArrowUp'], text: 'Go faster' },
    { caps: ['S', '↓'], codes: ['KeyS', 'ArrowDown'], text: 'Brake, then reverse' },
    { caps: ['A', '←'], codes: ['KeyA', 'ArrowLeft'], text: 'Steer left' },
    { caps: ['D', '→'], codes: ['KeyD', 'ArrowRight'], text: 'Steer right' },
    { caps: ['Space'], codes: ['Space'], text: 'Handbrake, to slide round corners' },
    { caps: ['H'], codes: ['KeyH'], text: 'Horn' },
    { caps: ['R'], codes: ['KeyR'], text: 'Next radio station' },
    { caps: ['B'], codes: ['KeyB'], text: 'Next song' },
    { caps: ['F', 'Enter'], codes: ['KeyF', 'Enter'], text: 'Get out' },
    { caps: ['1', '2'], codes: ['Digit1', 'Digit2'], text: 'Answer your passenger' },
  ] },
  { title: 'On foot', keys: [
    { caps: ['W', 'A', 'S', 'D'], text: 'Walk' },
    { caps: ['Shift'], codes: ['ShiftLeft', 'ShiftRight'], text: 'Hold to run' },
    { caps: ['F', 'Enter'], text: 'Get in the nearest car' },
  ] },
  { title: 'Any time', keys: [
    { caps: ['T', 'Esc'], codes: ['KeyT', 'Escape', 'KeyP'], text: 'Menu: main menu, exit, sound, your music, picture' },
    { caps: ['K'], codes: ['KeyK'], text: 'This key guide' },
    { caps: ['Y'], codes: ['KeyY'], text: 'City map: click a place for directions' },
    { caps: ['+', '−', 'Mouse wheel'], codes: ['Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract'], text: 'On the map: zoom in and out, drag to move' },
    { caps: ['1', '2', '3'], codes: ['Digit3'], text: 'Choose a job: taxi, bus or motorbike' },
    { caps: ['N'], codes: ['KeyN'], text: 'Skip two hours, day or night' },
    { caps: ['Mouse'], text: 'Look around' },
    { caps: ['F11'], text: 'Full screen' },
  ] },
  { title: 'Gamepad', keys: [
    { caps: ['Left stick'], text: 'Walk or steer' },
    { caps: ['Right stick'], text: 'Look around' },
    { caps: ['RT', 'LT'], text: 'Go, brake' },
    { caps: ['A'], text: 'Handbrake, or run' },
    { caps: ['Y'], text: 'Get in or out' },
    { caps: ['D-pad → ←'], text: 'Next radio station, next song' },
    { caps: ['D-pad ↑ ↓'], text: 'Answer your passenger' },
    { caps: ['Back', 'Start'], text: 'City map, menu' },
  ] },
];

export function drawGuide(into) {
  for (const { title, keys } of GUIDE) {
    const part = into.appendChild(document.createElement('section')); part.appendChild(document.createElement('h3')).textContent = title;
    const list = part.appendChild(document.createElement('dl'));
    for (const { caps, text } of keys) { const row = list.appendChild(document.createElement('div')), dt = row.appendChild(document.createElement('dt')); for (const c of caps) dt.appendChild(document.createElement('kbd')).textContent = c; row.appendChild(document.createElement('dd')).textContent = text; }
  }
}
