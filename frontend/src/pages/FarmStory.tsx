import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, MapPin, Pause, Play, Sprout } from 'lucide-react';
import { useReducedMotion } from 'framer-motion';
import field from '@/assets/field-sunrise.webp';
import tomato from '@/assets/tomato-hero.jpg';
import onion from '@/assets/onion-hero.jpg';

const scenes = [
  { image: field, title: 'Know the market.', accent: 'Sell smarter.', name: 'First light',
    text: 'Compare Karnataka mandi prices and see which market pays you more after transport.',
    action: 'Compare markets', tab: 0 },
  { image: tomato, title: 'See price trends.', accent: 'Plan ahead.', name: 'On the vine',
    text: 'See how a week of tomato prices can shape the forecast for the next three days.',
    action: 'Preview forecasts', tab: 1 },
  { image: onion, title: 'Spot a surplus.', accent: 'Reduce waste.', name: 'After harvest',
    text: 'Raise arrivals and see how much produce could be left without storage.',
    action: 'Test supply', tab: 2 },
];

export function FarmStory({ explore, showGuide, reading }: {
  explore: (index: number) => void;
  showGuide: () => void;
  reading: boolean;
}) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [offscreen, setOffscreen] = useState(false);
  const [focused, setFocused] = useState(false);
  const reduced = useReducedMotion();
  const root = useRef<HTMLElement>(null);
  const scene = scenes[index];
  const step = (delta: number) => setIndex(i => (i + delta + scenes.length) % scenes.length);
  const stopped = paused || reading || offscreen || focused || !!reduced;

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setOffscreen(!entry.isIntersecting));
    observer.observe(el);
    const hide = () => { if (document.hidden) setPaused(true); };
    document.addEventListener('visibilitychange', hide);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', hide);
    };
  }, []);

  return (
    <main className="farm-film" ref={root} aria-label="AgriPulse introduction"
      data-stopped={stopped} data-scene={index}>
      <div className="farm-stage" aria-hidden="true">
        {scenes.map((item,i) => <div className="farm-shot" data-active={i===index} key={item.name}>
          <img src={item.image} fetchPriority={i===0?'high':'auto'} alt=""/>
        </div>)}
        <div className="farm-mist"/>
        <div className="farm-sun"/>
        <div className="farm-dust">
          {Array.from({length:28},(_,i)=><i key={i} style={{
            left:(35+(i*29)%64)+'%', top:(18+(i*17)%80)+'%',
            animationDelay:-(i*1.83)+'s', animationDuration:6+(i%8)+'s',
            width:2+i%4, filter:i%4===0?'blur(2px)':undefined,
          }}/>)}
        </div>
      </div>
      <div className="farm-copy">
        <div className="farm-eyebrow"><Sprout size={19}/> Agricultural market intelligence</div>
        <h1 key={index}><span><b>{scene.title}</b></span><span><em>{scene.accent}</em></span></h1>
        <p key={scene.name}>{scene.text}</p>
        <div className="ag-actions" onMouseEnter={()=>setFocused(true)} onMouseLeave={()=>setFocused(false)}
          onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)}>
          <button type="button" className="ag-cta" onClick={()=>explore(scene.tab)}>{scene.action}<ArrowRight size={19}/></button>
          <button type="button" onClick={showGuide}><Play size={15} fill="currentColor"/> How it works</button>
        </div>
        <div className="ag-region"><MapPin size={16}/> Karnataka, India <span/> <strong>AGMARKNET</strong> price reports</div>
      </div>
      <div className="farm-controls" role="group" aria-label="Scene controls">
        {!reduced && <button aria-label={paused?'Play scenes':'Pause scenes'} onClick={()=>setPaused(!paused)}>
          {paused?<Play size={15} fill="currentColor"/>:<Pause size={15} fill="currentColor"/>}
        </button>}
        <div className="farm-chapter">
          <span>0{index+1} &nbsp; / &nbsp; 03</span> {scene.name}
          <div className="farm-track"><i key={index} onAnimationEnd={e=>{
            if(e.animationName==='farm-progress' && !reduced) step(1);
          }}/></div>
        </div>
        <button onClick={()=>step(-1)} aria-label="Previous scene"><ArrowLeft size={18}/></button>
        <button onClick={()=>step(1)} aria-label="Next scene"><ArrowRight size={18}/></button>
      </div>
    </main>
  );
}
