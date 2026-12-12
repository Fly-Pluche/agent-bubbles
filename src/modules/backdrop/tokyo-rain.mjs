export const tokyoRain = {
  paint(particle) {
    particle.style.setProperty('--ab-size', (9 + Math.random() * 24) + 'px');
    return 1.25 + Math.random() * 1.7;
  },
  art: `
    <defs>
      <linearGradient id="building" x2="0" y2="1"><stop stop-color="#48346e"/><stop offset="1" stop-color="#191836" stop-opacity="0"/></linearGradient>
      <linearGradient id="sun" x2="0" y2="1"><stop stop-color="#ffbc9a"/><stop offset="1" stop-color="#ff3997"/></linearGradient>
      <pattern id="city" width="10" height="14" patternUnits="userSpaceOnUse">
        <path d="M1 1h4v3H1z" fill="#f881dc"/><path d="M5 9h3v2H5z" fill="#7aabff"/>
      </pattern>
    </defs>
    <circle cx="218" cy="55" r="40" fill="url(#sun)" opacity=".87"/>
    <path d="M0 85L36 78V44H69V80H80V56H105V72L157 72V50H181V76H245V64H274V49H311V71H349V35H382V55H420V70H470V150H0Z" fill="url(#building)"/>
    <g fill="#e64668" stroke="#ff9963" stroke-width="1.5">
      <path d="M119 102L134 59 142 18 148 59 165 102H159Q142 65 125 102ZM132 77H152L142 47Z" fill-rule="evenodd"/>
      <path d="M131 59H152V65H131ZM137 32H147V37H137Z" fill="#fff0ce"/>
      <path d="M142 4V27M133 71L148 56M150 71L135 56" fill="none"/>
    </g>
    <circle cx="142" cy="5" r="3" fill="#ff5577"/>
    <path d="M0 29H35V92H60V67H100V92H175V82H207V65H244V87H326V56H359V96H403V116H0Z" fill="#261f4f"/>
    <path d="M3 35H29V89H3ZM68 70H93V99H68ZM213 70H239V98H213ZM333 61H355V96H333ZM368 40H380V57H368Z" fill="url(#city)"/>
    <path d="M0 29H35V85M60 67H101V92M204 66H244M326 56H359V87" fill="none" stroke="#4fe5ff" stroke-width="2"/>
    <path d="M40 50V96H55V50ZM251 70V95H260V70Z" stroke="#ff96dc" stroke-width="2" fill="#a64189"/>
    <path d="M44 56H51M44 66H51M44 78H51M44 87H51M278 55V90M285 55V90M292 55V90" stroke="#ffb9e8" stroke-width="2"/>
    <path d="M0 97H405V154H0Z" fill="url(#building)"/>
    <path d="M0 98H365M8 106H64M63 115H102M212 103H251M145 110H180M100 103H143M238 117H298" fill="none" stroke="#ff7dce" stroke-width="2" opacity=".68"/>
    <path d="M52 101H97M111 117H158M183 108H215M249 105H342" fill="none" stroke="#68dcff" stroke-width="2"/>
    <path d="M0 12Q82 47 157 21M0 19Q88 51 156 21" fill="none" stroke="#6b598c"/>`,
};
