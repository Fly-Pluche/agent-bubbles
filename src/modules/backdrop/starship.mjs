export const starship = {
  paint(particle) {
    particle.style.setProperty('--ab-size', (1 + Math.random() * 2.2) + 'px');
    return 7 + Math.random() * 8;
  },
  art: `
    <defs>
      <linearGradient id="hull" x2=".6" y2="1">
        <stop stop-color="#ddfcff"/><stop offset=".52" stop-color="#bfc2ff"/><stop offset="1" stop-color="#5155a3"/>
      </linearGradient>
      <linearGradient id="jet">
        <stop stop-color="#7b65ff" stop-opacity="0"/><stop offset=".8" stop-color="#4edfff"/><stop offset="1" stop-color="#ffffff"/>
      </linearGradient>
      <radialGradient id="dawn" cx=".25" cy=".04" r=".9">
        <stop stop-color="#fbc3ff"/><stop offset=".25" stop-color="#bc6ed5"/><stop offset=".6" stop-color="#434a88"/><stop offset="1" stop-color="#222452" stop-opacity="0"/>
      </radialGradient>
      <path id="spark" d="M0-6Q1 0 6 0Q1 0 0 6Q-1 0-6 0Q-1 0 0-6" fill="#ffedfc"/>
    </defs>
    <g transform="translate(337 87) rotate(-18)">
      <circle r="65" fill="url(#dawn)" opacity=".82"/>
      <path d="M-65 0A65 65 0 0 1 65 0" fill="none" stroke="#ffe2ff" stroke-width="1.3"/>
      <path d="M-57-28Q-18-36 8-30T58-26M-47-44Q-27-49-1-46T42-48" fill="none" stroke="#fff5ff" opacity=".28" stroke-width="3"/>
    </g>
    <path d="M20 153Q168 27 438 56" fill="none" stroke="#abbeff" opacity=".5" stroke-dasharray="4 8"/>
    <g transform="translate(163 52) rotate(-13)">
      <path d="M-153-14H-40V-3L-148-8ZM-137 13H-40V24L-137 19Z" fill="url(#jet)"/>
      <path d="M-43-10L-82-32-62-33 24-14 63-2 8-1ZM-43 12L-83 35-57 36 28 16 63 2 8 1Z" fill="url(#hull)" stroke="#dce8ff"/>
      <path d="M-41-14L-15-20 26-12 97 0 24 14-15 21-44 16Z" fill="#494b93"/>
      <path d="M-57 0L-25-13 2-12 97 0 0 11-23 12Z" fill="url(#hull)" stroke="#dfedff" stroke-width="1.5"/>
      <path d="M-20 1L21 2 73 1 17 10-19 10Z" fill="#5c61a5"/>
      <path d="M11 0Q30-13 58 0Z" fill="#113e68" stroke="#8af7ff" stroke-width="2"/>
      <path d="M-31-5H-1M-21-2H1M-56-24L-28-18M-56 26L-28 19" stroke="#6868b2" stroke-width="2"/>
      <path d="M-49-13V-4M-49 6V15" stroke="#bafaff" stroke-width="5"/>
      <circle r="2.3" cx="-63" cy="-30" fill="#ff83b2"/><circle r="2.3" cx="-63" cy="33" fill="#6ae1ff"/>
    </g>
    <use href="#spark" x="54" y="28"/><use href="#spark" x="251" y="83"/><use href="#spark" x="417" y="18"/>
    <g fill="#c2edff"><circle cx="33" cy="80" r="2"/><circle cx="78" cy="50" r="1.5"/><circle cx="264" cy="24" r="1.8"/><circle cx="391" cy="43" r="2"/></g>`,
};
