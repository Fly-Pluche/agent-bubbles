export const fireflyForest = {
  paint(particle) {
    particle.style.setProperty('--ab-size', (2 + Math.random() * 3.6) + 'px');
    particle.style.top = (4 + Math.random() * 94) + '%';
    return 4 + Math.random() * 7;
  },
  art: `
    <defs>
      <linearGradient id="teal" x2=".06" y2="1"><stop stop-color="#42977a"/><stop offset="1" stop-color="#0d322f" stop-opacity="0"/></linearGradient>
      <linearGradient id="pine" x2=".06" y2="1"><stop stop-color="#185343"/><stop offset=".6" stop-color="#123e3c"/><stop offset="1" stop-color="#0c2927" stop-opacity="0"/></linearGradient>
      <radialGradient id="glow"><stop stop-color="#ffffac"/><stop offset=".23" stop-color="#edfa73" stop-opacity=".8"/><stop offset="1" stop-color="#99d450" stop-opacity="0"/></radialGradient>
      <g id="tree"><path d="M0 0L-13 26-6 23-19 43-8 40-24 62-11 57-29 82-13 77-37 103H37L13 77 29 82 11 57 24 62 8 40 19 43 6 23 13 26Z" fill="url(#pine)"/></g>
      <g id="lantern"><circle r="13" fill="url(#glow)"/><circle r="2" fill="#ffffca"/></g>
    </defs>
    <path d="M162 9A33 33 0 1 0 199 60A39 39 0 0 1 162 9Z" fill="#fff5a8"/>
    <path d="M0 73Q80 37 150 70T300 46Q342 28 447 90V137H0Z" fill="url(#teal)"/>
    <g opacity=".77">
      <use href="#tree" transform="translate(81 27) scale(.86)"/>
      <use href="#tree" transform="translate(105 44) scale(.63)"/>
      <use href="#tree" transform="translate(123 56) scale(.59)"/>
      <use href="#tree" transform="translate(248 48) scale(.7)"/>
      <use href="#tree" transform="translate(310 42) scale(.68)"/>
      <use href="#tree" transform="translate(337 32) scale(.81)"/>
    </g>
    <use href="#tree" transform="translate(12 -22) scale(1.75)"/>
    <use href="#tree" transform="translate(45 8) scale(1.23)"/>
    <use href="#tree" transform="translate(72 49) scale(.91)"/>
    <use href="#tree" transform="translate(226 30) scale(.96)"/>
    <use href="#tree" transform="translate(269 16) scale(1.2)"/>
    <use href="#tree" transform="translate(301 49) scale(.87)"/>
    <use href="#lantern" transform="translate(30 51) scale(.64)"/>
    <use href="#lantern" transform="translate(70 21) scale(.47)"/>
    <use href="#lantern" transform="translate(102 77) scale(.9)"/>
    <use href="#lantern" transform="translate(197 44) scale(.68)"/>
    <use href="#lantern" transform="translate(253 65) scale(.81)"/>
    <use href="#lantern" transform="translate(301 14) scale(.6)"/>
    <use href="#lantern" transform="translate(343 51) scale(.7)"/>`,
};
