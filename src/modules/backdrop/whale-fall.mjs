export const whaleFall = {
  paint(particle) {
    particle.style.setProperty('--ab-size', (3 + Math.random() * 8) + 'px');
    return 10 + Math.random() * 12;
  },
  art: `
    <defs>
      <linearGradient id="blue" x2=".25" y2="1">
        <stop stop-color="#8feef8"/><stop offset=".48" stop-color="#378dc1"/><stop offset="1" stop-color="#275489"/>
      </linearGradient>
      <linearGradient id="rays" x2=".3" y2="1">
        <stop stop-color="#82f5ff" stop-opacity=".45"/><stop offset="1" stop-color="#88f9ff" stop-opacity="0"/>
      </linearGradient>
      <path id="fish" fill="#58cad5" d="M0 0Q9-8 21-1L26-5 25 4 20 1Q9 8 0 0"/>
    </defs>
    <path d="M221 0H259L66 149H0ZM270 0H289L178 146H124ZM317 0H357L273 156H202Z" fill="url(#rays)"/>
    <g transform="translate(19 5) rotate(-4 157 53)">
      <path d="M17 48C42 15 112 9 175 38Q214 56 249 40L257 47Q209 87 143 91C65 108 7 79 17 48" fill="#adeef1"/>
      <path d="M17 48C50 8 117 14 164 33Q178 35 192 26L187 42C211 48 229 46 252 37Q248 21 222 7Q249 2 273 22Q297 8 322 17Q298 24 278 45C244 72 175 75 126 61Q54 66 17 48" fill="url(#blue)" stroke="#a3f6ff" stroke-width="1.5"/>
      <path d="M18 51Q47 69 114 67M20 58Q61 81 110 73M28 68Q62 87 109 79M55 82Q80 91 116 85" fill="none" stroke="#377a9c" stroke-width="1.8" opacity=".8"/>
      <path d="M82 38Q113 22 150 39M188 56Q223 66 254 48" fill="none" stroke="#c5fdff" stroke-width="2" opacity=".55"/>
      <path d="M108 50Q147 52 192 108Q142 99 114 68" fill="#387bad" stroke="#93d7ee" stroke-width="1.5"/>
      <path d="M118 67Q147 92 184 105" fill="none" stroke="#d4f7ff" stroke-width="3"/>
      <circle cx="67" cy="46" r="4.6" fill="#102841"/><circle cx="66" cy="45" r="1.6" fill="white"/>
      <g fill="none" stroke="#b8f7ff" stroke-width="1.4"><circle cx="41" cy="16" r="5"/><circle cx="27" cy="26" r="3"/><circle cx="50" cy="6" r="2"/></g>
      <g fill="#d2f9fe"><circle cx="90" cy="38" r="1.9"/><circle cx="105" cy="32" r="2.6"/><circle cx="117" cy="32" r="1.6"/></g>
    </g>
    <use href="#fish" x="355" y="53"/><use href="#fish" x="385" y="65" opacity=".68"/><use href="#fish" x="406" y="40" opacity=".48"/>
    <path d="M0 138Q180 78 343 113T490 114M24 143Q143 95 287 115" fill="none" stroke="#67e3e9" stroke-width="2" opacity=".3"/>`,
};
