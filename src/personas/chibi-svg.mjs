// Original vectors drawn in a shared 96-unit portrait grid. The outline, fringe,
// ornament and jacket change together; the face remains legible at badge size.
const portraits = {
  gemini: {
    ink: '#39325c', hairLight: '#aeb7ff', hairDark: '#6656c9', iris: '#6254ac', coat: '#817add',
    silhouette: 'M12 52Q9 24 32 17Q47 9 64 19Q83 26 80 52L84 70Q77 74 70 67L71 78Q59 80 53 70H35Q25 79 18 76L20 67L11 72Z',
    fringe: 'M15 49Q12 24 35 19Q65 8 76 35L78 47Q65 44 58 31Q58 39 60 43Q51 42 46 33Q39 44 25 45Q29 40 29 37Q21 45 15 49Z',
    crown: '<path fill="HAIR" d="M13 34Q12 18 15 7Q27 11 36 21M56 20Q65 10 76 7Q79 19 77 33"/><path fill="#f6b8d7" stroke="none" d="M17 25L18 13Q25 16 29 21ZM64 21L73 13L74 26Z"/>',
    ornament: '<path fill="#ffe998" d="M66 25Q66 32 73 34Q66 36 64 44Q63 37 56 35Q63 32 66 25Z"/><path stroke="#e4defe" d="M21 32Q25 25 32 24"/>',
    jacket: '<path fill="#dcdafd" d="M31 76L45 89L37 91L27 80ZM60 76L47 89L55 91L65 80Z"/><circle cx="46" cy="91" r="2.5" fill="#ffe593"/>',
  },
  claude: {
    ink: '#663d3b', hairLight: '#ffd1a1', hairDark: '#d78059', iris: '#91593d', coat: '#dc9675',
    silhouette: 'M12 44Q10 20 33 15Q52 9 68 20Q80 28 80 46L82 65Q81 76 69 76Q60 77 53 69H34Q19 83 10 70Q15 63 12 44Z',
    fringe: 'M14 48Q11 25 35 18Q62 10 74 31L78 46Q66 43 59 32L58 39Q47 37 43 29Q37 41 20 45Q23 41 23 38Z',
    crown: '',
    ornament: '<g fill="#ffd5cb"><ellipse cx="68" cy="28" rx="4" ry="5"/><ellipse cx="73" cy="32" rx="5" ry="4"/><ellipse cx="71" cy="37" rx="4" ry="4"/><circle cx="65" cy="37" r="4"/><ellipse cx="63" cy="31" rx="5" ry="4"/></g><circle cx="68" cy="32" r="2.8" fill="#ffeb9c"/><path stroke="#ffe6c0" d="M19 33Q23 24 33 22"/>',
    jacket: '<path fill="#fff1d6" d="M31 75Q29 87 42 84L46 79L50 85Q62 88 62 76"/><path fill="#fff5d8" d="M56 84Q60 83 63 86Q66 83 70 84V91Q66 90 63 93Q60 90 56 91Z"/><path d="M63 86V92" fill="none"/>',
  },
  chatgpt: {
    ink: '#33595a', hairLight: '#ffffff', hairDark: '#a8c9ca', iris: '#267c75', coat: '#68bda9',
    silhouette: 'M13 48Q12 26 31 19L28 13L41 16Q53 8 67 20Q83 28 79 51L84 65L74 64L75 73L63 69L60 76L43 68L27 74L26 68L14 72L17 61L9 62Z',
    fringe: 'M14 47Q13 22 37 18Q62 10 75 35L78 46L67 42L61 34L63 44Q53 41 48 30Q47 38 39 43L39 36Q27 46 15 49Z',
    crown: '<g fill="#77cdbb"><path d="M18 30Q11 24 17 15L19 19Q24 14 25 7Q30 14 29 20L33 18Q33 25 29 29Z"/><path d="M59 26Q69 20 68 9Q74 13 74 20L78 16Q82 25 73 32Z"/></g><g fill="#c6efe0"><path d="M14 53L4 44L5 58L9 57L12 65L20 60ZM75 55L87 45L85 59L81 58L79 65L72 61Z"/></g>',
    ornament: '<path stroke="#f5ffff" d="M24 32Q30 24 39 23"/><path fill="#7ec9bb" d="M67 34L72 38L66 42L62 38Z"/>',
    jacket: '<path fill="#d8f7ee" d="M29 77L37 88L46 82L54 88L62 77L55 75L46 79L37 75Z"/><path fill="#3b8f84" d="M46 83L50 88L46 94L42 88Z"/>',
  },
  deepseek: {
    ink: '#2d4876', hairLight: '#8edaff', hairDark: '#3975ca', iris: '#345da1', coat: '#6ea8de',
    silhouette: 'M13 58Q6 34 22 23Q25 13 40 15Q61 11 74 26Q85 40 79 57Q73 69 83 72Q75 78 68 69Q64 78 53 72L36 70Q28 81 19 74Q12 78 8 68Q17 67 13 58Z',
    fringe: 'M14 49Q12 26 31 21Q53 8 68 24Q76 30 78 44Q68 44 61 35Q62 41 63 44Q51 42 45 33Q43 40 31 43L35 37Q25 45 14 49Z',
    crown: '',
    ornament: '<path fill="#73b4ec" d="M56 32Q58 24 65 25Q71 25 73 30Q76 30 78 26L79 31L84 30Q81 36 74 35Q68 44 59 39Q53 37 56 32Z"/><path d="M58 36Q64 41 71 36" fill="none" stroke="#e1f8ff"/><circle cx="61" cy="32" r="1.4" fill="#293e69" stroke="none"/><path d="M64 25Q62 19 59 22M65 24Q66 19 68 20" fill="none" stroke="#3b8ed0"/><path stroke="#c6edff" d="M21 33Q25 26 34 24"/>',
    jacket: '<path fill="#d6f2ff" d="M29 76Q32 85 44 85L41 91L48 88L53 92L50 84Q58 82 63 76L56 75Q47 82 36 75Z"/><path fill="#67b8eb" d="M46 84Q41 90 44 93Q49 96 51 91Q51 88 46 84Z"/>',
  },
};

// Additional routing presets keep the original chibi grid and have distinct silhouettes and emblems.
portraits.qwen = { ...portraits.gemini, ink: '#463760', hairLight: '#ddceff', hairDark: '#8766bc',
  iris: '#73509b', coat: '#977abc', crown: '',
  ornament: '<g fill="#eac9ff" stroke="#6e4b99"><path d="M68 21L75 31L68 41L61 31Z"/><path d="M74 27L79 34L74 40L70 34Z"/></g>' };
portraits.grok = { ...portraits.chatgpt, ink: '#333744', hairLight: '#d6d8df', hairDark: '#646978',
  iris: '#526173', coat: '#768298', crown: '',
  ornament: '<path d="M62 34Q67 22 76 25L72 29L80 27L72 35L74 30Z" fill="#eef4ff" stroke="#515c6c"/>' };
portraits.kimi = { ...portraits.deepseek, ink: '#283755', hairLight: '#869fc5', hairDark: '#445779',
  iris: '#366489', coat: '#749ebb',
  ornament: '<path d="M73 23A9 9 0 1 0 76 37Q64 35 73 23Z" fill="#ffdf99" stroke="#6a5770"/><path d="M78 22L79 25L82 26L79 27L78 30L77 27L74 26L77 25Z" fill="#f4d5a4" stroke="none"/>' };

function facialExpression(state, iris) {
  switch (state) {
    case 'thinking':
      return '<path d="M30 47L37 48M52 47L59 45" fill="none"/><g fill="currentColor" stroke="none"><ellipse cx="36" cy="53" rx="2.6" ry="3.7"/><ellipse cx="57" cy="53" rx="2.6" ry="3.7"/></g><path d="M43 64Q47 62 50 63" fill="none"/>';
    case 'done':
      return '<path d="M29 55Q33 44 38 54M52 54Q57 43 62 54" fill="none" stroke-width="3.2"/><path d="M40 61Q46 65 52 61Q50 74 43 68Z" fill="#ed9898"/>';
    case 'error':
      return '<path d="M31 47L38 53L31 57M61 47L54 53L61 57" fill="none" stroke-width="3"/><path d="M41 65Q43 61 46 64Q49 61 51 65" fill="none"/>';
    default: {
      const eyes = [34, 57].map(x => `<g transform="translate(${x} 52)"><ellipse rx="5.4" ry="7" fill="${iris}"/><path d="M-3 3Q0 6 3 3" fill="none" stroke="#d6efff" stroke-width="1.6"/><circle cx="-1.5" cy="-2.6" r="2.1" fill="white" stroke="none"/><circle cx="2.4" cy="0.6" r="1" fill="white" stroke="none"/></g>`);
      return `${eyes.join('')}<path d="M41 63Q46 69 51 62" fill="none"/>`;
    }
  }
}

function expressionMark(state) {
  switch (state) {
    case 'thinking':
      return '<g fill="#faf4ff" stroke="#797299" stroke-width="1.6"><circle cx="78" cy="18" r="2"/><circle cx="84" cy="14" r="3"/><circle cx="90" cy="8" r="4"/></g>';
    case 'done':
      return '<path d="M83 7L85 13L91 14L86 18L86 24L81 21L76 23L77 17L73 13L80 13Z" fill="#ffdf79" stroke="#9e703d" stroke-width="1.5"/>';
    case 'error':
      return '<path d="M80 24Q74 34 75 38Q77 44 83 41Q89 38 80 24Z" fill="#8fd8fc" stroke="#4278a0" stroke-width="1.7"/><path d="M78 35L77.7 37" stroke="white"/>';
    default:
      return '';
  }
}

let portraitNumber = 0;

/** Render a standalone portrait. size is in CSS pixels; idSuffix can identify the slot. */
export function renderChibiSvg(personaId = 'gemini', state = 'idle', opts = {}) {
  const id = Object.hasOwn(portraits, personaId) ? personaId : 'gemini';
  const face = ['idle', 'thinking', 'done', 'error'].includes(state) ? state : 'idle';
  const p = portraits[id];
  const suffix = String(opts?.idSuffix ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
  const gradientId = `ab-hair-${id}-${face}-${++portraitNumber}-${suffix}`;
  const requestedSize = opts?.size ?? 96;
  const size = Number.isFinite(requestedSize) && requestedSize > 0 ? requestedSize : 96;
  const hair = `url(#${gradientId})`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 96 96" role="img" aria-label="${id} · ${face}">
<defs><linearGradient id="${gradientId}" x2="0.34" y2="1"><stop stop-color="${p.hairLight}"/><stop offset="1" stop-color="${p.hairDark}"/></linearGradient></defs>
<g color="${p.ink}" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
<path d="${p.silhouette}" fill="${hair}"/>
<path fill="${p.coat}" d="M15 93Q17 76 33 74L37 70H55L59 74Q75 77 78 93Q47 98 15 93Z"/>
<path d="M38 68H54V75Q46 83 38 75Z" fill="#f5c4b0"/>
${p.jacket}
<g fill="#ffdcc8"><ellipse cx="18" cy="51" rx="6" ry="8"/><ellipse cx="74" cy="51" rx="6" ry="8"/></g>
<path d="M18 44Q19 22 45 21Q73 21 74 45L73 55Q71 73 47 75Q21 73 18 56Z" fill="#ffe3d2"/>
<g stroke="none" fill="#efa7a5"><ellipse cx="25" cy="59" rx="5.5" ry="2.9"/><ellipse cx="66" cy="59" rx="5.5" ry="2.9"/></g>
${facialExpression(face, p.iris)}
${p.crown.replaceAll('HAIR', hair)}
<path fill="${hair}" d="${p.fringe}"/>
${p.ornament}
${expressionMark(face)}
</g></svg>`;
}

export function getChibiInlineCode() {
  return [`const portraits = ${JSON.stringify(portraits)};`, 'let portraitNumber = 0;',
    facialExpression.toString(), expressionMark.toString(), renderChibiSvg.toString()].join('\n');
}
