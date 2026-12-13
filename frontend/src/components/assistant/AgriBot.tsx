import { useId } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

type Props = {
  size: number;
  state: 'idle' | 'hover' | 'dragging' | 'thinking';
  compact?: boolean;
};

export function AgriBot({ size, state, compact = false }: Props) {
  const id = useId().replace(/:/g, '');
  const still = useReducedMotion();
  const wave = state === 'hover';
  const floating = !still && !compact && state === 'idle';
  const paint = (name: string) => 'url(#' + id + name + ')';
  return (
    <svg width={size} height={size} viewBox={compact ? '3 0 94 72' : '0 0 100 108'}
      className="pointer-events-none shrink-0 overflow-visible" aria-hidden="true">
      <defs>
        <linearGradient id={id+'shell'} x2=".25" y2="1">
          <stop stopColor="#fff"/><stop offset=".52" stopColor="#fffdef"/>
          <stop offset=".83" stopColor="#d2eade"/><stop offset="1" stopColor="#86b6a2"/>
        </linearGradient>
        <linearGradient id={id+'green'} x2=".5" y2="1">
          <stop stopColor="#8fdb78"/><stop offset=".45" stopColor="#33975d"/>
          <stop offset="1" stopColor="#105338"/>
        </linearGradient>
        <linearGradient id={id+'screen'} x2=".25" y2="1">
          <stop stopColor="#286451"/><stop offset=".6" stopColor="#0a302d"/><stop offset="1" stopColor="#061d20"/>
        </linearGradient>
        <radialGradient id={id+'shadow'}>
          <stop stopColor="#123c29" stopOpacity=".34"/><stop offset="1" stopColor="#174d35" stopOpacity="0"/>
        </radialGradient>
      </defs>
      {!compact && <ellipse cx="50" cy="102" rx="33" ry="5" fill={paint('shadow')}/>}
      <motion.g initial={false} animate={{ y: floating ? [0,-3,0] : 0, rotate: !still && state==='dragging' ? -9 : 0 }}
        transition={floating ? {duration:3.5,repeat:Infinity,ease:'easeInOut'} : {duration:0.18}}
        style={{filter:'drop-shadow(0 3px 3px rgba(13,61,39,.22))'}}>
        {!compact && <g stroke="#16563d" strokeWidth="1.6">
          <path fill={paint('green')} d="M31 69Q20 66 16 79C12 95 29 92 31 69Z"/>

          <path fill={paint('shell')} d="M28 65H72Q73 96 50 96T28 65Z"/>
          <rect x="36" y="72" width="28" height="16" rx="8" fill="#175539"/>
          <path d="M40 80h5l3-5 4 10 3-5h5" fill="none" stroke="#ffdf8b" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round"/>
        </g>}
        <g stroke="#15573b" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M50 23Q50 15 46 11" fill="none" strokeWidth="3"/>
          <path d="M49 16Q48 3 30 5Q33 19 49 16Z" fill="#82cf50"/>
          <path d="M50 16Q51 2 70 1Q68 17 50 16Z" fill={paint('green')}/>
          <rect x="5" y="35" width="90" height="23" rx="10" fill={paint('green')}/>
          <path fill={paint('shell')} d="M12 44Q12 19 38 19H62Q88 19 88 44Q88 70 62 70H38Q12 70 12 44Z"/>
        </g>
        <rect x="18" y="26" width="64" height="37" rx="18" fill={paint('screen')} stroke="#b1d8c9" strokeWidth="2"/>
        <path d="M26 36Q31 29 44 30" fill="none" stroke="#fff" strokeOpacity=".26" strokeWidth="2.6" strokeLinecap="round"/>
        {state==='thinking' ? [36,50,64].map((x,i)=>
          <motion.circle key={x} cx={x} cy="45" r="4" fill="#adffbc"
            animate={{cy:still ? 45 : [45,39,45]}} transition={{duration:.8,delay:i*.14,repeat:Infinity}}/>
        ) : <>
          <motion.g fill="#96ffbc" style={{transformOrigin:'center',transformBox:'fill-box'}}
            animate={{scaleY:still || wave ? 1 : [1,1,.08,1,1]}}
            transition={{duration:4.6,times:[0,.75,.77,.79,1],repeat:Infinity}}>
            {wave ? <path d="M30 45Q35 34 40 45M60 45Q65 34 70 45" fill="none" stroke="#96ffbc" strokeLinecap="round" strokeWidth="4"/>
            : [35,65].map(x=><rect key={x} x={x-4} y="36" width="8" height="14" rx="4"/>)}
          </motion.g>
          <path d="M44 50Q50 57 56 50" stroke="#cdffcf" strokeWidth="3" strokeLinecap="round" fill="none"/>
          <path d="M28 52h4m36 0h4" stroke="#ffb967" strokeWidth="3" strokeLinecap="round"/>
        </>}
        {!compact && (
          <motion.g style={{transformOrigin:'71px 70px',transformBox:'view-box'}}
            animate={{rotate: wave ? (still ? -78 : [-66,-105,-65,-103,-78]) : 0}}
            transition={{duration:still ? 0 : wave ? .82 : .24}}>
            <path stroke="#16563d" strokeWidth="1.6" fill={paint('green')} d="M69 69Q80 66 84 79C88 95 71 92 69 69Z"/>
          </motion.g>
        )}
      </motion.g>
    </svg>
  );
}
