import React from 'react';

type P = { className?: string };
const base = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'square' as const, strokeLinejoin: 'miter' as const, 'aria-hidden': true };

export const IconChart = ({ className }: P) => (<svg {...base} className={className}><path d="M3 3v18h18" /><path d="M7 15l4-5 3 3 5-7" /></svg>);
export const IconFlask = ({ className }: P) => (<svg {...base} className={className}><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3" /><path d="M8 15h8" /></svg>);
export const IconRank = ({ className }: P) => (<svg {...base} className={className}><path d="M4 20V10h4v10M10 20V4h4v16M16 20v-7h4v7" /></svg>);
export const IconList = ({ className }: P) => (<svg {...base} className={className}><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>);
export const IconCal = ({ className }: P) => (<svg {...base} className={className}><rect x="3" y="5" width="18" height="16" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>);
export const IconShield = ({ className }: P) => (<svg {...base} className={className}><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /></svg>);
export const IconPlay = ({ className }: P) => (<svg {...base} className={className}><path d="M6 4l14 8-14 8z" fill="currentColor" /></svg>);
export const IconUpload = ({ className }: P) => (<svg {...base} className={className}><path d="M12 16V4M7 9l5-5 5 5M4 20h16" /></svg>);
export const IconChevron = ({ className, left }: P & { left?: boolean }) => (<svg {...base} className={className}><path d={left ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} /></svg>);
export const IconLayers = ({ className }: P) => (<svg {...base} className={className}><path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5" /></svg>);
export const IconSun = ({ className }: P) => (<svg {...base} className={className}><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" /></svg>);
export const IconClock = ({ className }: P) => (<svg {...base} className={className}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>);
export const IconBook = ({ className }: P) => (<svg {...base} className={className}><path d="M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z" /></svg>);
