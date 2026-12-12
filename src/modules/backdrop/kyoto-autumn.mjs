export const kyotoAutumn = {
  paint(particle) {
    particle.style.setProperty('--ab-size', (7 + Math.random() * 9) + 'px');
    particle.style.setProperty('--ab-rotate', (150 + Math.random() * 340) + 'deg');
    return 11 + Math.random() * 8;
  },
  art: `
    <defs>
      <linearGradient id="mist" x2="0" y2="1"><stop stop-color="#bd7540"/><stop offset=".96" stop-color="#f9d690" stop-opacity="0"/></linearGradient>
      <linearGradient id="leaf" x2=".35" y2="1"><stop stop-color="#ffb247"/><stop offset=".8" stop-color="#dc3b29"/></linearGradient>
      <path id="maple" d="M0-18L3-5 11-13 8-2 16-5 9 3 14 7 3 6 0 15-1 6-13 8-9 3-17-5-7-2-11-13-3-6Z" fill="url(#leaf)"/>
    </defs>
    <circle cx="215" cy="53" r="35" fill="#fa7552"/>
    <path d="M0 98Q50 51 118 72L158 84Q217 59 245 61Q287 23 326 42Q380 78 429 78L480 120H0Z" fill="url(#mist)" opacity=".58"/>
    <path d="M0 111L100 87 167 98Q273 48 316 79T466 115V152H0Z" fill="url(#mist)"/>
    <g fill="#b73720">
      <path d="M95 33Q139 46 203 33L196 43Q161 51 101 43Z"/>
      <path d="M111 43H124L118 108H106ZM173 43H186L191 108H179Z"/>
      <path d="M95 56H201V63H95ZM145 43H151V62H145Z"/>
      <path d="M91 29Q145 42 207 29L203 35Q146 48 95 35ZM107 96H119L118 108H106ZM178 96H190L191 108H179Z" fill="#5e3130"/>
    </g>
    <path d="M0 0Q52 15 95 0L104 0Q52 31 0 15ZM12 10Q51 48 83 37L77 42Q57 47 29 32L53 64 46 62 0 12Z" fill="#724027"/>
    <use href="#maple" transform="translate(14 24) rotate(-25) scale(1.4)"/>
    <use href="#maple" transform="translate(46 15) rotate(60) scale(1.25)"/>
    <use href="#maple" transform="translate(84 15) rotate(-24) scale(.95)"/>
    <use href="#maple" transform="translate(77 39) rotate(19) scale(.7)"/>
    <use href="#maple" transform="translate(54 64) rotate(-76) scale(1.1)"/>
    <use href="#maple" transform="translate(23 55) rotate(-55) scale(.62)"/>
    <use href="#maple" transform="translate(109 9) rotate(50) scale(.8)"/>
    <g fill="none" stroke="#753e36" stroke-linecap="round" stroke-width="2">
      <path d="M255 26Q261 25 264 30Q267 24 274 24M274 16Q279 16 281 19Q283 15 288 15M311 33Q315 32 318 36Q319 32 324 31"/>
    </g>
    <path d="M40 109H245M104 115H145M171 118H231M52 124H105M115 128H187" stroke="#e38a37" stroke-width="2" opacity=".69"/>`,
};
