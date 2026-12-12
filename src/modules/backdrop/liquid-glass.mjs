export const liquidGlass = {
  paint(particle) {
    particle.style.setProperty('--ab-size', (6 + Math.random() * 16) + 'px');
    return 17 + Math.random() * 14;
  },
  art: `
    <defs>
      <linearGradient id="ribbon" x1="0" y1=".1" x2=".8" y2="1">
        <stop stop-color="#72a8ff"/><stop offset=".26" stop-color="#aafaff" stop-opacity=".42"/>
        <stop offset=".38" stop-color="#759cff"/><stop offset=".45" stop-color="#fff"/>
        <stop offset=".62" stop-color="#cf8afa" stop-opacity=".74"/><stop offset=".8" stop-color="#ffb3d7" stop-opacity=".16"/><stop offset="1" stop-color="#6ea6ef"/>
      </linearGradient>
      <radialGradient id="film" cx=".32" cy=".28" r=".74">
        <stop stop-color="#ffffff" stop-opacity=".98"/><stop offset=".32" stop-color="#97eeff" stop-opacity=".34"/>
        <stop offset=".62" stop-color="#b6b6ff" stop-opacity=".45"/><stop offset=".85" stop-color="#8e97ef" stop-opacity=".85"/><stop offset=".94" stop-color="#e6d5ff"/><stop offset="1" stop-color="#94baf9"/>
      </radialGradient>
      <g id="pearl">
        <circle r="41" fill="url(#film)" stroke="#fff" stroke-width="1.5"/>
        <path d="M-32-14A36 36 0 0 1 12-32" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
        <path d="M-10 36Q21 40 34 13" fill="none" stroke="#ffd7db" stroke-width="3" stroke-linecap="round"/>
        <ellipse cx="-18" cy="-16" rx="9" ry="5" transform="rotate(-28 -18 -16)" fill="white"/>
      </g>
    </defs>
    <path d="M-40 32Q53 141 132 50T279 46Q351 140 433 43" fill="none" stroke="url(#ribbon)" stroke-width="44" opacity=".79"/>
    <path d="M-50 45Q50 165 143 64T269 57Q351 174 452 46" fill="none" stroke="#fff" stroke-width="2"/>
    <use href="#pearl" transform="translate(70 37) scale(.51)"/>
    <use href="#pearl" transform="translate(127 81) scale(.26)"/>
    <use href="#pearl" transform="translate(197 54) scale(1.14)"/>
    <use href="#pearl" transform="translate(310 44) scale(.62)"/>
    <use href="#pearl" transform="translate(350 68) scale(.26)"/>`,
};
