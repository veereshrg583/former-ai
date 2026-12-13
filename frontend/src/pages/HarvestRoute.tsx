/** A decorative field-to-warehouse scene. All quantities are rendered in HTML. */
export function HarvestRoute({ onion }: {onion:boolean}) {
  const crop = onion ? '#ad426e' : '#dc4727'
  return <svg className="harvest-route" viewBox="0 0 760 300" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
    <defs>
      <linearGradient id="agSky" x2="0" y2="1"><stop stopColor="#e6f2df"/><stop offset=".48" stopColor="#ffedbf"/></linearGradient>
      <linearGradient id="agSun" x2="0" y2="1"><stop stopColor="#ffb445"/><stop offset="1" stopColor="#ffec92"/></linearGradient>
      <g id="agTree"><path d="M0 0Q-19 -5 0 -79Q20 -5 0 0" fill="#327457"/><path d="M0 5V-70Q18 -8 0 0" fill="#175443"/></g>
      <g id="agCrate">
        {[4,12,20,28].map(x=><circle key={x} cx={x} cy="0" r="4.5" fill={crop}/>)}
        <path fill="#cb782b" d="M0 0h32v15H0z"/><path stroke="#ffbd57" strokeWidth="4" d="M0 3h32M0 10h32"/><path stroke="#8c4a27" strokeWidth="2" d="M3 0v15M29 0v15"/>
      </g>
    </defs>
    <path fill="url(#agSky)" d="M0 0h760v300H0z"/>
    <circle cx="388" cy="115" r="85" fill="#fff6c1" opacity=".7"/><circle cx="388" cy="115" r="60" fill="url(#agSun)"/>
    <g className="ag-birds" stroke="#355a42" strokeWidth="2.4" fill="none" strokeLinecap="round">
      {[ [248,76],[277,51],[302,70],[465,46] ].map(([x,y])=><path key={x} transform={`translate(${x} ${y})`} d="M0 0q7 0 10 6q3 -7 10 -7"/>)}
    </g>
    <path d="M0 125Q115 24 261 114T507 96Q622 17 760 99V250H0" fill="#c0cf9e"/>
    <path d="M0 150Q95 87 253 136T521 121T760 108V235H0" fill="#85ad83"/>
    <path d="M0 171Q213 120 437 164T760 139V290H0" fill="#e2be58"/>
    {Array.from({length:17},(_,i)=><path key={i} d={`M${i*53} 207l${300-i*24} -49l18 2L${i*53+27} 207`} fill="#96ad47"/>)}
    {[175,196,220,247,450,474,695,717,746].map((x,i)=><use key={x} href="#agTree" transform={`translate(${x} 196) scale(${.75+i%3*.28})`}/>)}
    <g transform="translate(500 87)">
      <path fill="#e7a053" d="M0 41L62 0H151L184 41V118H0Z"/>
      <path fill="#fff3ce" d="M0 41L62 0L124 41V118H0Z"/>
      <path fill="#235844" d="M-10 43L61 -5H149L192 43H121L61 5L-3 49Z"/>
      <path fill="#103d33" d="M25 118V61H99V118Z"/>
      <path stroke="#af682d" strokeWidth="4" d="M19 61H105M12 58V118M112 58V118"/>
      <path fill="#49735a" d="M46 27h30v14H46zM133 60h17v26h-17zM158 60h17v26h-17z"/>
      <use href="#agCrate" x="29" y="103"/><use href="#agCrate" x="62" y="103"/><use href="#agCrate" x="29" y="87"/>
    </g>
    <path fill="#f7dca2" d="M0 205H760V258H0z"/>
    <path stroke="#fff2ca" strokeWidth="3" strokeDasharray="28 16" d="M0 235H760"/>
    <g className="ag-truck">
      <ellipse cx="347" cy="228" rx="88" ry="6" fill="#a98549" opacity=".45"/>
      <path fill="#174c38" d="M266 177H365V159H400L423 186V219H266Z"/>
      <path fill="#f5a12d" d="M365 159H400L423 186V213H365Z"/>
      <path fill="#285449" d="M375 166H398L414 186H375Z"/>
      <path stroke="#fff0b3" strokeWidth="5" d="M416 201H424"/>
      {[0,1,2].map(i=><g key={i}><use href="#agCrate" x={267+i*32} y="161"/><use href="#agCrate" x={267+i*32} y="176"/></g>)}
      {[292,394].map(x=><g key={x}><circle cx={x} cy="215" r="15" fill="#18372e"/><circle cx={x} cy="215" r="7" fill="#ffefcc"/></g>)}
    </g>
    <path fill="#62964b" d="M0 240Q183 267 435 250T760 241V300H0Z"/>
    {Array.from({length:14},(_,i)=><path key={i} d={`M${i*68-54} 310l${175-i*23} -56l12 0l${-142+i*23} 56`} fill="#93b748"/>)}
    {[135,179,223,542,587,630,676,723,759].map(x=><g key={x} transform={`translate(${x} ${294+x%17})`}>
      <path fill="#174e39" d="M0 6Q-51 5 -43 -40Q-15 -39 -9 -19Q-13 -49 8 -61Q19 -41 9 -19Q23 -39 39 -31Q31 1 0 6"/>
      <circle cx="1" cy="-19" r="14" fill={crop}/><path d="M-8 -32l8 5l9 -6l-8 1l-4 -6v6z" fill="#a9ca4f"/>
    </g>)}
  </svg>
}
