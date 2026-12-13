import { useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, ChartNoAxesCombined, Menu, Scale, SlidersHorizontal, Sprout, Store, X } from 'lucide-react';
import { AnimatedLogo } from '@/components/brand/AnimatedLogo';
import { FarmStory } from './FarmStory';
import './landing.css';
import { LandingDemo } from './LandingDemo';
import tomato from '@/assets/tomato-hero.jpg';

const features = [
  { icon: Store, title: 'Mandi prices', text: 'Check reported rates', page: 'overview',
    guide: 'Choose tomato or onion to compare reported prices. Check the market, grade and report date before comparing prices.' },
  { icon: ChartNoAxesCombined, title: 'Price forecasts', text: 'Look up to 14 days ahead', page: 'price-forecasting',
    guide: 'Pick a market, model and forecast period. Compare the estimate with past prices and the baseline. Forecasts are estimates, not guaranteed sale prices.' },
  { icon: Scale, title: 'Supply & demand', text: 'Spot surplus and shortages', page: 'supply-demand',
    guide: 'Enter arrivals, expected demand and available storage. See how much of a surplus can be stored and how much remains at risk.' },
  { icon: SlidersHorizontal, title: 'What-if simulator', text: 'Test changes in arrivals', page: 'what-if',
    guide: 'Try a 30% rise in arrivals or a 20% increase in demand. See how the gap changes before deciding where to sell.' },
] as const;

export function LandingPage() {
  const [reading, setReading] = useState(false);
  const [menu, setMenu] = useState(false);
  const [selected, setSelected] = useState(0);
  const explore = (index: number) => {
    setMenu(false);
    guide.current?.close();
    setSelected(index);
    const section = document.getElementById('explore');
    section?.focus({preventScroll:true});
    section?.scrollIntoView({behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
  };
  const guide = useRef<HTMLDialogElement>(null);
  const links = <>
    <a href="#home" aria-current="page" onClick={() => setMenu(false)}>Home</a>
    <a href="#explore" onClick={e=>{e.preventDefault();explore(0);}}>Mandi prices</a>
    <a href="#explore" onClick={e=>{e.preventDefault();explore(1);}}>Forecasts</a>
    <a href="#explore" onClick={e=>{e.preventDefault();explore(3);}}>Simulator</a>
  </>;
  return (
    <div className="ag-home" id="home" onKeyDown={e => { if (e.key === 'Escape') setMenu(false); }}>
      <div className="ag-shell">
        <header className="ag-nav">
          <a className="ag-brand" href="#home" aria-label="AgriPulse AI home">
            <AnimatedLogo size={43} /><span>AgriPulse <b>AI</b></span>
          </a>
          <nav aria-label="Main" className="ag-links">{links}</nav>
          <a className="ag-open" href="#overview">Open dashboard <ArrowUpRight size={18}/></a>
          <button aria-label="Toggle navigation" className="ag-menu" aria-expanded={menu}
            onClick={() => setMenu(!menu)}>{menu ? <X/> : <Menu/>}</button>
          {menu && <nav className="ag-pop" aria-label="Mobile">{links}</nav>}
        </header>
        <FarmStory explore={explore} reading={reading || menu} showGuide={()=>{
          setReading(true);
          guide.current?.showModal();
        }}/>
        <nav className="ag-tools" aria-label="Explore market tools">
          {features.map(({icon: Icon, title, text, page}, i) =>
            <a href="#explore" onClick={e=>{e.preventDefault();explore(i);}} key={page}>
              <i><Icon size={24} strokeWidth={1.7}/></i>
              <span>{title}<small>{text}</small></span>
            </a>
          )}
        </nav>
      </div>
      <section id="explore" tabIndex={-1} className="ag-explore" aria-label="Explore AgriPulse">
        <div className="ag-story">
          <div className="ag-intro"><Sprout size={18}/> Explore AgriPulse</div>
          <h2>From harvest to market.</h2>
          <p>Check reports from Karnataka mandis or try the sample tools. One quintal (q) equals 100 kg.</p>
          <img src={tomato} alt="Ripe tomatoes on the vine" loading="lazy"/>
        </div>
        <div className="ag-demo">
          <div className="ag-switch">{features.map(({title,icon:Icon},i)=>
            <button key={title} aria-pressed={selected===i} onClick={()=>setSelected(i)}><Icon size={16}/>{title}</button>)}</div>
          <div key={selected} className="ag-example">
            <h3>{features[selected].title}{selected>1 && ' · Demo'}</h3>
            <LandingDemo page={features[selected].page}/>
          </div>
        </div>
      </section>
      <footer className="ag-end"><span>AgriPulse AI · HACKIGNITE 1.0</span><button onClick={()=>window.scrollTo({top:0,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})}>Back to top ↑</button></footer>
      <dialog onClose={()=>setReading(false)} className="ag-guide" ref={guide} aria-labelledby="guide-title"
        onClick={e => { if (e.target === guide.current) guide.current?.close(); }}>
        <div>
          <button aria-label="Close guide" onClick={() => guide.current?.close()}><X/></button>
          <h2 id="guide-title">How AgriPulse works</h2>
          {features.map(({title, guide: text, page}, i) =>
            <section key={page}><a href="#explore" onClick={e=>{e.preventDefault();explore(i);}}>{i+1}. {title} <ArrowUpRight size={16}/></a><p>{text}</p></section>
          )}
          <a className="ag-cta" href="#explore" onClick={e=>{e.preventDefault();explore(0);}}>Compare markets <ArrowRight size={18}/></a>
        </div>
      </dialog>
    </div>
  );
}
