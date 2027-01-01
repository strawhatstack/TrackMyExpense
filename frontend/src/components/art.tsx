import { useId } from 'react';

const colours = {
  wallet: ['#f2bfff', '#ab67ff', '#6827cc', '#35118a'],
  parcel: ['#abfbdb', '#58e6b5', '#2bc59b', '#078f77'],
  receipt: ['#ffe3b4', '#ffae59', '#ff7734', '#da4a0a'],
  refund: ['#ffb1b9', '#ff7784', '#fc455e', '#bd1d42'],
};
export type Art = keyof typeof colours;
// The illustrations share lighting, raised edges and a soft contact shadow.
export function Illustration({ kind }: { kind: Art }) {
  const id = useId(),
    c = colours[kind];
  const fill = (name: string) => 'url(#' + id + name + ')';
  return (
    <svg className="art" viewBox="0 0 120 120" aria-hidden>
      <defs>
        <linearGradient id={id + 'face'} x2=".75" y2="1">
          {c.map((stopColor, i) => (
            <stop key={stopColor} offset={[0, 0.34, 0.79, 1][i]} stopColor={stopColor} />
          ))}
        </linearGradient>
        <linearGradient id={id + 'side'} x2=".8" y2=".4">
          <stop stopColor={c[1]} />
          <stop offset="1" stopColor={c[3]} />
        </linearGradient>
        <linearGradient id={id + 'gold'} x2=".4" y2="1">
          <stop stopColor="#fff9be" />
          <stop offset=".5" stopColor="#ffbe28" />
          <stop offset="1" stopColor="#fa7d0b" />
        </linearGradient>
        <linearGradient id={id + 'white'} x2="0" y2="1">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="#ffffffcc" />
        </linearGradient>
        <filter id={id + 'blur'} x="-50%" y="-200%" width="200%" height="500%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
      </defs>
      <ellipse cx="65" cy="104" rx="37" ry="7" fill={c[3]} opacity=".4" filter={fill('blur')} />
      {kind === 'wallet' && (
        <g transform="rotate(-6 60 60)">
          <rect x="16" y="34" width="78" height="64" rx="13" fill={fill('side')} />
          <rect x="21" y="37" width="71" height="12" rx="6" fill="#3a137c" />
          <circle cx="67" cy="32" r="23" fill="#db6422" />
          <circle cx="63" cy="31" r="22" stroke="#ffde84" strokeWidth="2" fill={fill('gold')} />
          <circle cx="63" cy="31" r="17" fill="none" stroke="#ee8e23" strokeWidth="2" />
          <text x="55" y="39" fill="#bd6011" fontSize="24" fontWeight="800">
            ₹
          </text>
          <rect x="17" y="45" width="82" height="59" rx="14" fill={c[3]} />
          <rect
            x="15"
            y="42"
            width="81"
            height="58"
            rx="13"
            fill={fill('face')}
            stroke="#dcacff"
            strokeWidth="1"
          />
          <rect x="66" y="64" width="37" height="22" rx="9" fill={c[3]} />
          <rect x="65" y="60" width="38" height="22" rx="9" fill={fill('face')} />
          <circle cx="78" cy="71" r="6" fill={fill('gold')} />
        </g>
      )}
      {kind === 'parcel' && (
        <g transform="rotate(3 60 60)">
          <path
            fill={fill('side')}
            d="M15 38 59 19q5-2 11 0l36 12v54q0 4-5 7l-31 17q-5 3-12 1L19 98q-5-2-5-7Z"
          />
          <path fill={fill('face')} d="M13 39l51 13v57L18 97q-5-1-5-7Z" />
          <path d="M13 39 52 19q5-3 12-2l38 10q8 2 3 5L64 53Z" fill={c[0]} />
          <path fill="#fffeed" d="m30 44 42-25 14 4-42 25Z" />
          <path fill="#fff9" d="m30 44 14 4v15l-14-4Z" />
          <text
            transform="translate(20 79) skewY(14)"
            fill="#5a1fc2"
            fontSize="13"
            fontWeight="850"
          >
            zepto
          </text>
        </g>
      )}
      {kind === 'receipt' && (
        <g transform="rotate(10 60 60)">
          <path fill={fill('side')} d="M33 23h58q13 0 13 16v48H43v11L30 93Z" />
          <path
            fill={fill('face')}
            stroke="#ffb762"
            strokeWidth="1"
            d="M94 24q-10 1-10 17v62q0 4-4 1l-7-6-9 7-9-7-9 7-9-7-8 6q-4 3-4-2V39q0-16 12-16Z"
          />
          {[41, 55, 69, 83].map((y, i) => (
            <g key={y}>
              <rect x="38" y={y + 2} rx="3" width={i === 3 ? 23 : 35} height="5" fill="#da6116" />
              <rect x="37" y={y} rx="3" width={i === 3 ? 23 : 35} height="5" fill={fill('white')} />
            </g>
          ))}
        </g>
      )}
      {kind === 'refund' && (
        <g transform="rotate(9 60 60)">
          <rect x="23" y="29" width="78" height="77" rx="19" fill={fill('side')} />
          <rect x="19" y="25" width="78" height="77" rx="19" fill={fill('face')} />
          {[3, 0].map((y) => (
            <path
              key={y}
              d="M47 53h13a15 15 0 0 1 0 30h-7M50 42 39 53l11 11"
              fill="none"
              stroke={y ? c[3] : fill('white')}
              strokeWidth="9"
              strokeLinecap="round"
              strokeLinejoin="round"
              transform={'translate(0 ' + y + ')'}
            />
          ))}
        </g>
      )}
    </svg>
  );
}
