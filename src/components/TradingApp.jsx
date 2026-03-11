import { useState, useCallback } from "react";

const RULES_LABELS = ['High Options Vol','IV Rank Favorable','Near S/R Level','Chart Pattern','Volume Confirmation','MA Aligned','Unusual Activity'];

const scoreClass = s => s>=75?'#16a34a':s>=50?'#d97706':'#dc2626';
const scoreBg = s => s>=75?'#dcfce7':s>=50?'#fef3c7':'#fee2e2';
const flowColor = f => f==='Strong Inflow'?'#14532d':f==='Inflow'?'#16a34a':f==='Neutral'?'#6b7280':f==='Outflow'?'#dc2626':'#7f1d1d';
const flowBg = f => f==='Strong Inflow'?'#bbf7d0':f==='Inflow'?'#dcfce7':f==='Neutral'?'#f3f4f6':f==='Outflow'?'#fee2e2':'#fecaca';
const CC = {'Very High':'#16a34a','High':'#2563eb','Medium':'#d97706','Low':'#dc2626'};

export default function EdTradingSystem() {
  const [page, setPage] = useState('screener');
  const [scanType, setScanType] = useState('full');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState(null);
  const [flowResults, setFlowResults] = useState(null);
  const [flowLoading, setFlowLoading] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const [trades, setTrades] = useState(() => {
    try { return JSON.parse(localStorage.getItem('edtrades2')||'[]'); } catch{ return []; }
  });
  const [tradeForm, setTradeForm] = useState({ticker:'',action:'CALLS',strike:'',entry:'',date:new Date().toISOString().split('T')[0],pattern:'',stop:'',target:'',notes:''});
  const [closeModal, setCloseModal] = useState(null);
  const [closeForm, setCloseForm] = useState({exit:'',date:new Date().toISOString().split('T')[0],lesson:''});
  const [checker, setChecker] = useState({ticker:'',bias:'auto',notes:''});
  const [checkerResult, setCheckerResult] = useState(null);
  const [checkerLoading, setCheckerLoading] = useState(false);
  const [scanError, setScanError] = useState(null);

  const saveTrades = t => { localStorage.setItem('edtrades2', JSON.stringify(t)); setTrades(t); };

  const callAI = async (prompt, maxTokens=4000) => {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({model:'claude-sonnet-4-20250514', max_tokens: maxTokens, messages:[{role:'user',content:prompt}]})
    });
    if (!resp.ok) throw new Error(`API error ${resp.status}`);
    const data = await resp.json();
    if (data.error) throw new Error(data.error.message);
    const text = (data.content||[]).map(b=>b.text||'').join('');
    return JSON.parse(text.replace(/```json[\s\S]*?```|```[\s\S]*?```/g, m => m.replace(/```json|```/g,'')).replace(/^[^{[]*/,'').replace(/[^}\]]*$/,''));
  };

  const today = new Date().toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric'});

  const buildScreenerPrompt = type => {
    const schema = `{"ticker":"str","name":"str","sector":"str","price":0,"priceChange":0,"action":"CALLS|PUTS","score":0,"pattern":"str","patternDetail":"str","support":0,"resistance":0,"srStatus":"str","ma20":0,"ma50":0,"ma200":0,"ivRank":0,"optionsVolume":"str","unusualActivity":false,"unusualNote":"str","suggestedStrike":"str","expiry":"str","targetMove":"str","stopLoss":"str","timeframe":"str","thesis":"str","rules":[true,false,true,true,false,true,false]}`;
    const base = `Expert stock screener for Ed Mazorowicz, options trader. Today: ${today}.
Rules to score each stock (rules array = 7 true/false values):
1.High options volume & liquidity 2.IV rank favorable 3.Near/breaking S/R 4.Chart pattern(cup&handle,half-moon,rounded top/bottom,H&S,channel) 5.Volume confirmation 6.MA alignment(20/50/200) 7.Unusual options activity
Score=% of rules that pass. Rank descending. Return ONLY raw JSON no markdown:`;
    if(type==='full') return `${base} {"stocks":[${schema}]} — 8 stocks mixed calls/puts ranked by score.`;
    if(type==='calls') return `${base} {"stocks":[${schema}]} — 8 CALLS only, near/breaking resistance, bullish patterns, above MAs.`;
    if(type==='puts') return `${base} {"stocks":[${schema}]} — 8 PUTS only, Tim Knight style, low IV puts, breaking support, below MAs.`;
    if(type==='unusual') return `${base} {"stocks":[${schema}]} — 6 stocks with unusual options sweeps/blocks.`;
  };

  const runScreener = useCallback(async () => {
    setLoading(true); setResults(null); setScanError(null); setExpanded(null);
    try {
      const r = await callAI(buildScreenerPrompt(scanType), 4000);
      setResults(r.stocks || []);
    } catch(e) { setScanError(e.message); }
    setLoading(false);
  }, [scanType]);

  const runFlow = useCallback(async () => {
    setFlowLoading(true); setFlowResults(null);
    try {
      const prompt = `Market analyst. Today: ${today}. Ed needs sector money flow for options trading.
Return ONLY raw JSON: {"marketBias":"Bullish|Bearish|Mixed","marketNote":"str","sectorFlow":[{"sector":"str","flow":"Strong Inflow|Inflow|Neutral|Outflow|Strong Outflow","change":0,"note":"str","topCalls":"str","topPuts":"str"}],"topIn":[{"ticker":"str","name":"str","sector":"str","reason":"str"}],"topOut":[{"ticker":"str","name":"str","sector":"str","reason":"str"}]}
All 10 sectors. 5 inflow stocks (calls), 5 outflow stocks (puts).`;
      const r = await callAI(prompt, 3000);
      setFlowResults(r);
    } catch(e) { setFlowResults({error: e.message}); }
    setFlowLoading(false);
  }, []);

  const runChecker = useCallback(async () => {
    if (!checker.ticker.trim()) return;
    setCheckerLoading(true); setCheckerResult(null);
    try {
      const prompt = `Expert options analyst checking ${checker.ticker.toUpperCase()} for Ed Mazorowicz. Today: ${today}.
Bias: ${checker.bias==='auto'?'determine best direction':'only '+checker.bias}${checker.notes?'. Context: '+checker.notes:''}
Evaluate 7 rules: 1.High options vol 2.IV rank favorable 3.Near S/R 4.Chart pattern 5.Volume confirm 6.MA alignment 7.Unusual activity
Return ONLY raw JSON:
{"ticker":"str","name":"str","sector":"str","price":0,"priceChange":0,"action":"CALLS|PUTS","score":0,"recommendation":"Strong Setup|Good Setup|Weak Setup|Avoid","pattern":"str","patternDetail":"str","support":0,"resistance":0,"srStatus":"str","ma20":0,"ma50":0,"ma200":0,"ivRank":0,"ivNote":"str","suggestedStrike":"str","expiry":"str","targetMove":"str","stopLoss":"str","timeframe":"str","thesis":"str","liquidity":{"rating":"Excellent|Good|Fair|Poor","avgDailyVol":"str","bidAsk":"str","openInterest":"str","note":"str"},"rules":[true,false,true,true,false,true,false],"ruleNotes":["str","str","str","str","str","str","str"]}`;
      const r = await callAI(prompt, 2000);
      setCheckerResult(r);
    } catch(e) { setCheckerResult({error: e.message}); }
    setCheckerLoading(false);
  }, [checker]);

  const logTrade = () => {
    if (!tradeForm.ticker.trim()) return;
    const t = {...tradeForm, ticker: tradeForm.ticker.toUpperCase(), id: Date.now(), status:'open', exit:null, closeDate:null, lesson:null, pnl:null};
    saveTrades([...trades, t]);
    setTradeForm({ticker:'',action:'CALLS',strike:'',entry:'',date:new Date().toISOString().split('T')[0],pattern:'',stop:'',target:'',notes:''});
  };

  const closeTrade = () => {
    const updated = trades.map(t => {
      if (t.id !== closeModal) return t;
      const exit = parseFloat(closeForm.exit)||0;
      const pnl = ((exit - parseFloat(t.entry||0)) * (t.action==='PUTS'?-1:1)).toFixed(2);
      return {...t, exit, closeDate: closeForm.date, lesson: closeForm.lesson, pnl, status: parseFloat(pnl)>=0?'win':'loss'};
    });
    saveTrades(updated);
    setCloseModal(null);
  };

  const prefill = (ticker,action,strike,pattern,stop,target) => {
    setTradeForm(f => ({...f, ticker, action, strike, pattern, stop, target}));
    setPage('journal');
  };

  const open = trades.filter(t=>t.status==='open');
  const closed = trades.filter(t=>t.status!=='open');
  const wins = closed.filter(t=>t.status==='win');
  const totalPnl = closed.reduce((s,t)=>s+parseFloat(t.pnl||0),0);

  const s = { bg:'#ffffff', bg2:'#f8f9fa', bg3:'#f0f2f5', border:'#e0e4ea', text:'#111827', text2:'#4b5563', text3:'#9ca3af', green:'#16a34a', red:'#dc2626', blue:'#1d4ed8' };

  const RuleDots = ({rules}) => (
    <div style={{display:'flex',gap:4,flexWrap:'wrap',marginTop:4}}>
      {(rules||[]).map((r,i)=>(
        <span key={i} title={`${RULES_LABELS[i]}: ${r===true?'Pass':r===false?'Fail':'N/A'}`}
          style={{width:10,height:10,borderRadius:'50%',display:'inline-block',background:r===true?s.green:r===false?s.red:'#d1d5db',cursor:'help',flexShrink:0}} />
      ))}
    </div>
  );

  const Badge = ({text, color, bg}) => (
    <span style={{background:bg||'#f3f4f6',color:color||s.text2,padding:'2px 9px',borderRadius:4,fontSize:11,fontWeight:700,letterSpacing:0.5}}>{text}</span>
  );

  const navStyle = active => ({background:'none',border:'none',borderBottom:`3px solid ${active?s.text:'transparent'}`,marginBottom:-2,color:active?s.text:s.text3,padding:'11px 16px',fontFamily:'DM Sans,sans-serif',fontSize:13,fontWeight:500,cursor:'pointer',transition:'all 0.15s'});
  const btnStyle = (variant='primary') => ({padding:'8px 18px',borderRadius:7,fontFamily:'DM Sans,sans-serif',fontSize:13,fontWeight:500,cursor:'pointer',border:'none',background:variant==='primary'?s.text:'transparent',color:variant==='primary'?'#fff':s.text2,border:variant!=='primary'?`1px solid ${s.border}`:'none'});
  const inputStyle = {width:'100%',padding:'7px 10px',border:`1px solid ${s.border}`,borderRadius:7,fontFamily:'DM Sans,sans-serif',fontSize:13,color:s.text,background:'#fff',outline:'none'};
  const cardStyle = {background:'#fff',border:`1px solid ${s.border}`,borderRadius:10,boxShadow:'0 1px 3px rgba(0,0,0,0.07)',marginBottom:16};

  return (
    <div style={{minHeight:'100vh',background:s.bg,color:s.text,fontFamily:'DM Sans,system-ui,sans-serif',fontSize:14}}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=DM+Sans:wght@400;500;600;700&display=swap');
        *{box-sizing:border-box;margin:0;padding:0} ::-webkit-scrollbar{width:4px} ::-webkit-scrollbar-thumb{background:#e0e4ea;border-radius:2px}
        .hover-row:hover td{background:#f8f9fa!important} .scan-card{border:2px solid #e0e4ea;border-radius:9px;padding:13px 15px;cursor:pointer;transition:all 0.15s;background:#fff}
        .scan-card:hover{border-color:#9ca3af} .scan-card.sel{border-color:#111827;background:#111827;color:#fff}
        input:focus,select:focus{border-color:#111827!important;outline:none}
      `}</style>

      {/* Header */}
      <div style={{background:s.text,color:'#fff',padding:'13px 24px',display:'flex',alignItems:'center',justifyContent:'space-between'}}>
        <div>
          <div style={{fontFamily:'DM Mono,monospace',fontSize:14,fontWeight:500,letterSpacing:1}}>ED MAZOROWICZ — TRADING SYSTEM</div>
          <div style={{fontSize:11,color:'#9ca3af',marginTop:2,letterSpacing:0.5}}>SCREENER · MONEY FLOW · STOCK CHECKER · TRADE JOURNAL · PERFORMANCE</div>
        </div>
        <div style={{fontFamily:'DM Mono,monospace',fontSize:11,color:'#6b7280'}}>{new Date().toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric'})}</div>
      </div>

      {/* Nav */}
      <div style={{background:'#fff',borderBottom:`2px solid ${s.border}`,padding:'0 24px',display:'flex'}}>
        {[['screener','📊 Screener'],['flow','💰 Money Flow'],['checker','🔍 Stock Checker'],['journal','📓 Trade Journal'],['performance','📈 Performance']].map(([id,label])=>(
          <button key={id} style={navStyle(page===id)} onClick={()=>setPage(id)}>{label}</button>
        ))}
      </div>

      <div style={{maxWidth:1280,margin:'0 auto',padding:'22px 24px'}}>

        {/* ===== SCREENER ===== */}
        {page==='screener' && (
          <div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:10,marginBottom:18}}>
              {[['full','Full Scan','All criteria, mixed calls & puts'],['calls','Calls Only','Resistance breaks, bullish patterns'],['puts','Puts Only','Tim Knight style, low IV puts'],['unusual','Unusual Activity','Large sweeps & blocks']].map(([id,label,desc])=>(
                <div key={id} className={`scan-card${scanType===id?' sel':''}`} onClick={()=>setScanType(id)}>
                  <div style={{fontSize:13,fontWeight:600,marginBottom:3}}>{label}</div>
                  <div style={{fontSize:11,color:scanType===id?'#9ca3af':s.text3}}>{desc}</div>
                </div>
              ))}
            </div>

            {/* Rule Legend */}
            <div style={{...cardStyle,marginBottom:14}}>
              <div style={{padding:'10px 18px',display:'flex',flexWrap:'wrap',gap:12,alignItems:'center'}}>
                <span style={{fontSize:10,fontWeight:600,letterSpacing:1,textTransform:'uppercase',color:s.text3}}>Rule Dots:</span>
                {RULES_LABELS.map((r,i)=>(
                  <div key={i} style={{display:'flex',alignItems:'center',gap:5,fontSize:11,color:s.text2}}>
                    <span style={{width:9,height:9,borderRadius:'50%',background:s.green,display:'inline-block'}}/>
                    {r}
                  </div>
                ))}
                <div style={{display:'flex',alignItems:'center',gap:5,fontSize:11,color:s.text2}}><span style={{width:9,height:9,borderRadius:'50%',background:s.red,display:'inline-block'}}/>= Fail</div>
                <div style={{display:'flex',alignItems:'center',gap:5,fontSize:11,color:s.text2}}><span style={{width:9,height:9,borderRadius:'50%',background:'#d1d5db',display:'inline-block'}}/>= N/A</div>
              </div>
            </div>

            <div style={{display:'flex',gap:10,alignItems:'center',marginBottom:18}}>
              <button style={btnStyle()} onClick={runScreener} disabled={loading}>
                {loading ? 'Scanning...' : '▶ Run Screener'}
              </button>
            </div>

            {loading && <div style={{textAlign:'center',padding:'50px 0'}}><div style={{width:28,height:28,border:`3px solid ${s.border}`,borderTopColor:s.text,borderRadius:'50%',animation:'spin 0.8s linear infinite',display:'inline-block',marginBottom:12}}/>
              <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
              <div style={{fontSize:12,color:s.text3,letterSpacing:1}}>SCANNING MARKET · APPLYING ED'S RULES · RANKING BY SCORE</div></div>}

            {scanError && <div style={{background:'#fee2e2',border:'1px solid #fca5a5',borderRadius:8,padding:'12px 16px',color:s.red,fontSize:13}}>⚠ {scanError}</div>}

            {results && !loading && (
              <div style={cardStyle}>
                <div style={{overflowX:'auto'}}>
                  <table style={{width:'100%',borderCollapse:'collapse'}}>
                    <thead>
                      <tr style={{background:s.bg2}}>
                        {['Score','Ticker','Company / Sector','Action','Price','Pattern','S/R Status','MAs','IVR','Strike/Exp','Rules',''].map((h,i)=>(
                          <th key={i} style={{fontSize:10,fontWeight:600,letterSpacing:1,textTransform:'uppercase',color:s.text3,padding:'9px 12px',textAlign:'left',borderBottom:`1px solid ${s.border}`,whiteSpace:'nowrap'}}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {results.map((stk,i)=>(
                        <>
                          <tr key={i} className="hover-row" style={{cursor:'pointer',borderBottom:`1px solid ${s.bg3}`}} onClick={()=>setExpanded(expanded===i?null:i)}>
                            <td style={{padding:'10px 12px'}}><span style={{background:scoreBg(stk.score||0),color:scoreClass(stk.score||0),padding:'3px 9px',borderRadius:20,fontSize:12,fontFamily:'DM Mono,monospace',fontWeight:500}}>{stk.score||0}%</span></td>
                            <td style={{padding:'10px 12px',fontFamily:'DM Mono,monospace',fontSize:14,fontWeight:500}}>{stk.ticker}</td>
                            <td style={{padding:'10px 12px'}}><div style={{fontSize:12,color:s.text2}}>{stk.name}</div><div style={{fontSize:11,color:s.text3}}>{stk.sector}</div></td>
                            <td style={{padding:'10px 12px'}}><Badge text={stk.action} color={stk.action==='CALLS'?'#16a34a':'#dc2626'} bg={stk.action==='CALLS'?'#dcfce7':'#fee2e2'}/></td>
                            <td style={{padding:'10px 12px'}}><div style={{fontFamily:'DM Mono,monospace',fontSize:13}}>${(stk.price||0).toFixed(2)}</div><div style={{fontSize:11,color:(stk.priceChange||0)>=0?s.green:s.red}}>{(stk.priceChange||0)>=0?'+':''}{(stk.priceChange||0).toFixed(2)}%</div></td>
                            <td style={{padding:'10px 12px',fontSize:12,color:s.blue,fontWeight:500}}>{stk.pattern}</td>
                            <td style={{padding:'10px 12px'}}><div style={{fontSize:11,color:s.text2}}>{stk.srStatus}</div><div style={{fontSize:10,color:s.text3,fontFamily:'DM Mono,monospace'}}>S${stk.support} R${stk.resistance}</div></td>
                            <td style={{padding:'10px 12px'}}><div style={{display:'flex',gap:4}}>
                              {['20','50','200'].map((ma,mi)=>{const val=[stk.ma20,stk.ma50,stk.ma200][mi];return<span key={ma} style={{fontSize:10,fontWeight:700,color:(stk.price||0)>val?s.green:s.red}}>{ma}d</span>;})}
                            </div></td>
                            <td style={{padding:'10px 12px'}}><span style={{fontFamily:'DM Mono,monospace',fontSize:12,color:(stk.ivRank||0)>70?s.red:(stk.ivRank||0)>40?'#d97706':s.green,fontWeight:600}}>{stk.ivRank}</span></td>
                            <td style={{padding:'10px 12px'}}><div style={{fontFamily:'DM Mono,monospace',fontSize:12,color:s.blue}}>{stk.suggestedStrike}</div><div style={{fontSize:11,color:s.text3}}>{stk.expiry}</div></td>
                            <td style={{padding:'10px 12px'}}><RuleDots rules={stk.rules}/></td>
                            <td style={{padding:'10px 12px'}}><button style={{...btnStyle('outline'),padding:'4px 10px',fontSize:11}} onClick={e=>{e.stopPropagation();prefill(stk.ticker,stk.action,`${stk.suggestedStrike} ${stk.expiry}`,stk.pattern,stk.stopLoss,stk.targetMove)}}>+ Add</button></td>
                          </tr>
                          {expanded===i && (
                            <tr key={`exp-${i}`} style={{background:s.bg2}}>
                              <td colSpan={12} style={{padding:'14px 18px'}}>
                                <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:14,marginBottom:12}}>
                                  {[['Target Move',stk.targetMove,stk.action==='CALLS'?s.green:s.red],['Timeframe',stk.timeframe,s.text],['Stop Loss',stk.stopLoss,s.red],['Options Vol',stk.optionsVolume,s.text]].map(([l,v,c])=>(
                                    <div key={l}><div style={{fontSize:10,fontWeight:600,textTransform:'uppercase',letterSpacing:0.8,color:s.text3,marginBottom:3}}>{l}</div><div style={{fontFamily:'DM Mono,monospace',fontSize:13,color:c}}>{v}</div></div>
                                  ))}
                                  <div><div style={{fontSize:10,fontWeight:600,textTransform:'uppercase',letterSpacing:0.8,color:s.text3,marginBottom:3}}>MA 20d / 50d / 200d</div><div style={{fontFamily:'DM Mono,monospace',fontSize:12}}>${stk.ma20} / ${stk.ma50} / ${stk.ma200}</div></div>
                                  <div><div style={{fontSize:10,fontWeight:600,textTransform:'uppercase',letterSpacing:0.8,color:s.text3,marginBottom:3}}>Unusual Activity</div><div style={{fontSize:12,color:stk.unusualActivity?'#d97706':s.text3}}>{stk.unusualActivity?`⚡ ${stk.unusualNote}`:'None'}</div></div>
                                </div>
                                <div style={{fontSize:10,fontWeight:600,textTransform:'uppercase',letterSpacing:0.8,color:s.text3,marginBottom:4}}>Pattern Detail</div>
                                <div style={{fontSize:12,color:s.text2,marginBottom:10}}>{stk.patternDetail}</div>
                                <div style={{fontSize:10,fontWeight:600,textTransform:'uppercase',letterSpacing:0.8,color:s.text3,marginBottom:4}}>Trade Thesis</div>
                                <div style={{fontSize:12,color:s.text2,background:'#fff',border:`1px solid ${s.border}`,borderRadius:6,padding:'9px 13px',lineHeight:1.6}}>{stk.thesis}</div>
                              </td>
                            </tr>
                          )}
                        </>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ===== MONEY FLOW ===== */}
        {page==='flow' && (
          <div>
            <div style={{display:'flex',gap:10,marginBottom:18}}>
              <button style={btnStyle()} onClick={runFlow} disabled={flowLoading}>{flowLoading?'Loading...':'▶ Load Today\'s Flow'}</button>
            </div>
            {flowLoading && <div style={{textAlign:'center',padding:'40px 0',color:s.text3}}>Loading sector flow...</div>}
            {flowResults?.error && <div style={{background:'#fee2e2',border:'1px solid #fca5a5',borderRadius:8,padding:'12px 16px',color:s.red}}>{flowResults.error}</div>}
            {flowResults && !flowResults.error && !flowLoading && (
              <div>
                <div style={{...cardStyle,padding:'14px 20px',display:'flex',alignItems:'center',gap:20,flexWrap:'wrap'}}>
                  <div><div style={{fontSize:10,letterSpacing:1,color:s.text3,marginBottom:3}}>MARKET BIAS</div>
                  <div style={{fontSize:18,fontWeight:700,color:flowResults.marketBias==='Bullish'?s.green:flowResults.marketBias==='Bearish'?s.red:'#d97706'}}>{flowResults.marketBias}</div></div>
                  <div style={{borderLeft:`1px solid ${s.border}`,paddingLeft:20,fontSize:13,color:s.text2,flex:1}}>{flowResults.marketNote}</div>
                </div>
                <div style={{display:'grid',gridTemplateColumns:'repeat(2,1fr)',gap:10,marginBottom:16}}>
                  {(flowResults.sectorFlow||[]).map((sec,i)=>(
                    <div key={i} style={{...cardStyle,marginBottom:0,padding:'12px 16px',display:'flex',alignItems:'center',justifyContent:'space-between'}}>
                      <div><div style={{fontSize:13,fontWeight:500}}>{sec.sector}</div><div style={{fontSize:11,color:s.text3,marginTop:2}}>{sec.note}</div>
                      <div style={{fontSize:11,marginTop:4}}><span style={{color:s.green}}>▲ {sec.topCalls}</span>&nbsp;&nbsp;<span style={{color:s.red}}>▼ {sec.topPuts}</span></div></div>
                      <div style={{textAlign:'right'}}><span style={{background:flowBg(sec.flow),color:flowColor(sec.flow),padding:'2px 9px',borderRadius:4,fontSize:11,fontWeight:700}}>{sec.flow}</span>
                      <div style={{fontSize:12,fontWeight:700,marginTop:4,color:(sec.change||0)>=0?s.green:s.red}}>{(sec.change||0)>=0?'+':''}{(sec.change||0).toFixed(1)}%</div></div>
                    </div>
                  ))}
                </div>
                <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:16}}>
                  {[['▲ Top Inflow — CALLS',flowResults.topIn||[],s.green],['▼ Top Outflow — PUTS',flowResults.topOut||[],s.red]].map(([title,stocks,color])=>(
                    <div key={title} style={cardStyle}>
                      <div style={{padding:'13px 18px 10px',borderBottom:`1px solid ${s.border}`,fontSize:13,fontWeight:600,color}}>{title}</div>
                      <table style={{width:'100%',borderCollapse:'collapse'}}>
                        <tbody>{stocks.map((stk,i)=>(
                          <tr key={i} className="hover-row"><td style={{padding:'9px 14px',fontFamily:'DM Mono,monospace',fontWeight:600,fontSize:13}}>{stk.ticker}</td><td style={{padding:'9px 14px',fontSize:12}}>{stk.name}</td><td style={{padding:'9px 14px',fontSize:11,color:s.text3}}>{stk.sector}</td><td style={{padding:'9px 14px',fontSize:11,color:s.text2}}>{stk.reason}</td></tr>
                        ))}</tbody>
                      </table>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ===== STOCK CHECKER ===== */}
        {page==='checker' && (
          <div>
            <div style={cardStyle}>
              <div style={{padding:'14px 20px 12px',borderBottom:`1px solid ${s.border}`,fontSize:13,fontWeight:600}}>Check Any Stock Against Ed's Rules</div>
              <div style={{padding:'16px 20px'}}>
                <div style={{display:'grid',gridTemplateColumns:'180px 160px 1fr auto',gap:12,alignItems:'end'}}>
                  <div><div style={{fontSize:11,fontWeight:600,letterSpacing:0.8,textTransform:'uppercase',color:s.text3,marginBottom:5}}>Ticker Symbol</div>
                  <input style={{...inputStyle,fontSize:15,fontWeight:600,textTransform:'uppercase'}} placeholder="e.g. NVDA" value={checker.ticker} onChange={e=>setChecker(c=>({...c,ticker:e.target.value.toUpperCase()}))} onKeyDown={e=>e.key==='Enter'&&runChecker()}/></div>
                  <div><div style={{fontSize:11,fontWeight:600,letterSpacing:0.8,textTransform:'uppercase',color:s.text3,marginBottom:5}}>Direction</div>
                  <select style={inputStyle} value={checker.bias} onChange={e=>setChecker(c=>({...c,bias:e.target.value}))}>
                    <option value="auto">Auto Detect</option><option value="CALLS">Calls</option><option value="PUTS">Puts</option>
                  </select></div>
                  <div><div style={{fontSize:11,fontWeight:600,letterSpacing:0.8,textTransform:'uppercase',color:s.text3,marginBottom:5}}>Notes (Optional)</div>
                  <input style={inputStyle} placeholder="e.g. saw unusual activity, near 200d MA..." value={checker.notes} onChange={e=>setChecker(c=>({...c,notes:e.target.value}))}/></div>
                  <button style={{...btnStyle(),height:36,whiteSpace:'nowrap'}} onClick={runChecker} disabled={checkerLoading}>{checkerLoading?'Checking...':'🔍 Check Stock'}</button>
                </div>
              </div>
            </div>

            {checkerLoading && <div style={{textAlign:'center',padding:'40px 0',color:s.text3}}>Analyzing {checker.ticker}...</div>}
            {checkerResult?.error && <div style={{background:'#fee2e2',border:'1px solid #fca5a5',borderRadius:8,padding:'12px 16px',color:s.red}}>{checkerResult.error}</div>}

            {checkerResult && !checkerResult.error && !checkerLoading && (() => {
              const cr = checkerResult;
              const liq = cr.liquidity || {};
              const liqColor = liq.rating==='Excellent'?s.green:liq.rating==='Good'?s.blue:liq.rating==='Fair'?'#d97706':s.red;
              const liqBg = liq.rating==='Excellent'?'#dcfce7':liq.rating==='Good'?'#dbeafe':liq.rating==='Fair'?'#fef3c7':'#fee2e2';
              const recColor = cr.recommendation==='Strong Setup'?s.green:cr.recommendation==='Good Setup'?s.blue:cr.recommendation==='Weak Setup'?'#d97706':s.red;
              const recBg = cr.recommendation==='Strong Setup'?'#dcfce7':cr.recommendation==='Good Setup'?'#dbeafe':cr.recommendation==='Weak Setup'?'#fef3c7':'#fee2e2';
              return (
                <div>
                  <div style={{...cardStyle,padding:'16px 20px',display:'grid',gridTemplateColumns:'auto auto auto auto 1fr',gap:0,alignItems:'center',marginBottom:16}}>
                    <div style={{paddingRight:24}}><div style={{fontFamily:'DM Mono,monospace',fontSize:26,fontWeight:500}}>{cr.ticker}</div><div style={{fontSize:12,color:s.text2}}>{cr.name}</div><div style={{fontSize:11,color:s.text3}}>{cr.sector}</div></div>
                    <div style={{borderLeft:`1px solid ${s.border}`,padding:'0 24px'}}><div style={{fontSize:10,color:s.text3,letterSpacing:1,marginBottom:3}}>PRICE</div><div style={{fontFamily:'DM Mono,monospace',fontSize:20}}>${(cr.price||0).toFixed(2)}</div><div style={{fontSize:11,color:(cr.priceChange||0)>=0?s.green:s.red}}>{(cr.priceChange||0)>=0?'+':''}{(cr.priceChange||0).toFixed(2)}%</div></div>
                    <div style={{borderLeft:`1px solid ${s.border}`,padding:'0 24px'}}><div style={{fontSize:10,color:s.text3,letterSpacing:1,marginBottom:5}}>SCORE</div><span style={{background:scoreBg(cr.score||0),color:scoreClass(cr.score||0),padding:'4px 12px',borderRadius:20,fontSize:18,fontFamily:'DM Mono,monospace'}}>{cr.score||0}%</span></div>
                    <div style={{borderLeft:`1px solid ${s.border}`,padding:'0 24px'}}><div style={{fontSize:10,color:s.text3,letterSpacing:1,marginBottom:5}}>VERDICT</div><span style={{background:recBg,color:recColor,padding:'4px 12px',borderRadius:6,fontSize:12,fontWeight:700}}>{cr.recommendation}</span><div style={{marginTop:8}}><Badge text={cr.action} color={cr.action==='CALLS'?s.green:s.red} bg={cr.action==='CALLS'?'#dcfce7':'#fee2e2'}/></div></div>
                    <div style={{borderLeft:`1px solid ${s.border}`,paddingLeft:24,fontSize:13,color:s.text2,lineHeight:1.6}}>{cr.thesis}</div>
                  </div>

                  <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:16}}>
                    <div style={cardStyle}>
                      <div style={{padding:'13px 18px 10px',borderBottom:`1px solid ${s.border}`,fontSize:13,fontWeight:600}}>Rule-by-Rule Breakdown</div>
                      <div style={{padding:'6px 16px'}}>
                        {RULES_LABELS.map((name,i)=>(
                          <div key={i} style={{display:'flex',alignItems:'flex-start',gap:10,padding:'9px 0',borderBottom:i<6?`1px solid ${s.bg3}`:'none'}}>
                            <span style={{width:12,height:12,borderRadius:'50%',background:(cr.rules||[])[i]===true?s.green:(cr.rules||[])[i]===false?s.red:'#d1d5db',display:'inline-block',marginTop:2,flexShrink:0}}/>
                            <div style={{flex:1}}><div style={{fontSize:12,fontWeight:600}}>{name}</div><div style={{fontSize:11,color:s.text3,marginTop:2}}>{(cr.ruleNotes||[])[i]||''}</div></div>
                            <div style={{fontSize:11,fontWeight:700,color:(cr.rules||[])[i]===true?s.green:(cr.rules||[])[i]===false?s.red:s.text3,whiteSpace:'nowrap',paddingLeft:8}}>
                              {(cr.rules||[])[i]===true?'✓ PASS':(cr.rules||[])[i]===false?'✗ FAIL':'N/A'}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div style={{...cardStyle,marginBottom:14}}>
                        <div style={{padding:'13px 18px 10px',borderBottom:`1px solid ${s.border}`,display:'flex',alignItems:'center',justifyContent:'space-between'}}>
                          <span style={{fontSize:13,fontWeight:600}}>Options Liquidity & IVR</span>
                          <span style={{background:liqBg,color:liqColor,padding:'3px 10px',borderRadius:5,fontSize:12,fontWeight:700}}>{liq.rating||'—'}</span>
                        </div>
                        <div style={{padding:'14px 18px'}}>
                          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12,marginBottom:12}}>
                            {[['Avg Daily Vol',liq.avgDailyVol],['Bid/Ask Spread',liq.bidAsk],['Open Interest',liq.openInterest]].map(([l,v])=>(
                              <div key={l}><div style={{fontSize:10,fontWeight:600,textTransform:'uppercase',letterSpacing:0.8,color:s.text3,marginBottom:3}}>{l}</div><div style={{fontFamily:'DM Mono,monospace',fontSize:13}}>{v||'—'}</div></div>
                            ))}
                            <div><div style={{fontSize:10,fontWeight:600,textTransform:'uppercase',letterSpacing:0.8,color:s.text3,marginBottom:3}}>IV Rank (IVR)</div>
                            <div style={{fontFamily:'DM Mono,monospace',fontSize:20,fontWeight:500,color:(cr.ivRank||0)>70?s.red:(cr.ivRank||0)>40?'#d97706':s.green}}>{cr.ivRank||'—'}<span style={{fontSize:12}}>/100</span></div>
                            <div style={{fontSize:10,color:s.text3,marginTop:2}}>{cr.ivNote||''}</div></div>
                          </div>
                          <div style={{fontSize:12,color:s.text2,background:s.bg2,padding:'8px 12px',borderRadius:6}}>{liq.note||''}</div>
                        </div>
                      </div>

                      <div style={cardStyle}>
                        <div style={{padding:'13px 18px 10px',borderBottom:`1px solid ${s.border}`,fontSize:13,fontWeight:600}}>Suggested Trade</div>
                        <div style={{padding:'14px 18px'}}>
                          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12,marginBottom:12}}>
                            {[['Strike / Expiry',`${cr.suggestedStrike} ${cr.expiry}`,s.blue],['Target',cr.targetMove,cr.action==='CALLS'?s.green:s.red],['Stop Loss',cr.stopLoss,s.red],['Timeframe',cr.timeframe,s.text],['Support',`$${cr.support}`,s.text],['Resistance',`$${cr.resistance}`,s.text]].map(([l,v,c])=>(
                              <div key={l}><div style={{fontSize:10,fontWeight:600,textTransform:'uppercase',letterSpacing:0.8,color:s.text3,marginBottom:3}}>{l}</div><div style={{fontFamily:'DM Mono,monospace',fontSize:13,color:c,fontWeight:500}}>{v}</div></div>
                            ))}
                          </div>
                          <div style={{paddingTop:10,borderTop:`1px solid ${s.border}`,marginBottom:12}}>
                            <div style={{fontSize:11,fontWeight:600,textTransform:'uppercase',letterSpacing:0.8,color:s.text3,marginBottom:4}}>Pattern</div>
                            <div style={{fontSize:13,color:s.blue,fontWeight:600,marginBottom:3}}>{cr.pattern}</div>
                            <div style={{fontSize:12,color:s.text2}}>{cr.patternDetail}</div>
                          </div>
                          <button style={{...btnStyle('outline'),background:'#dcfce7',color:s.green,border:'1px solid #86efac',fontSize:12,padding:'5px 12px'}} onClick={()=>prefill(cr.ticker,cr.action,`${cr.suggestedStrike} ${cr.expiry}`,cr.pattern,cr.stopLoss,cr.targetMove)}>+ Add to Trade Journal</button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* ===== JOURNAL ===== */}
        {page==='journal' && (
          <div>
            <div style={cardStyle}>
              <div style={{padding:'13px 18px 10px',borderBottom:`1px solid ${s.border}`,fontSize:13,fontWeight:600}}>Log New Trade</div>
              <div style={{padding:'16px 18px'}}>
                <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:12,marginBottom:12}}>
                  {[['Ticker','ticker','text','e.g. AAPL'],['Strike / Expiry','strike','text','e.g. $185C Mar 21'],['Entry Price','entry','number','e.g. 2.45'],['Date','date','date','']].map(([l,k,t,ph])=>(
                    <div key={k}><div style={{fontSize:11,fontWeight:600,letterSpacing:0.8,textTransform:'uppercase',color:s.text3,marginBottom:5}}>{l}</div>
                    <input style={{...inputStyle,textTransform:k==='ticker'?'uppercase':'none'}} type={t} placeholder={ph} value={tradeForm[k]} onChange={e=>setTradeForm(f=>({...f,[k]:e.target.value}))}/></div>
                  ))}
                  <div><div style={{fontSize:11,fontWeight:600,letterSpacing:0.8,textTransform:'uppercase',color:s.text3,marginBottom:5}}>Action</div>
                  <select style={inputStyle} value={tradeForm.action} onChange={e=>setTradeForm(f=>({...f,action:e.target.value}))}><option>CALLS</option><option>PUTS</option></select></div>
                  {[['Pattern','pattern','e.g. Cup & Handle'],['Stop Loss','stop','e.g. Close below $182'],['Target','target','e.g. +8% to $195']].map(([l,k,ph])=>(
                    <div key={k}><div style={{fontSize:11,fontWeight:600,letterSpacing:0.8,textTransform:'uppercase',color:s.text3,marginBottom:5}}>{l}</div>
                    <input style={inputStyle} placeholder={ph} value={tradeForm[k]} onChange={e=>setTradeForm(f=>({...f,[k]:e.target.value}))}/></div>
                  ))}
                  <div style={{gridColumn:'1/-1'}}><div style={{fontSize:11,fontWeight:600,letterSpacing:0.8,textTransform:'uppercase',color:s.text3,marginBottom:5}}>Notes / Thesis</div>
                  <input style={inputStyle} placeholder="Why this trade? Which rules does it check?" value={tradeForm.notes} onChange={e=>setTradeForm(f=>({...f,notes:e.target.value}))}/></div>
                </div>
                <button style={btnStyle()} onClick={logTrade}>+ Log Trade</button>
              </div>
            </div>

            {[['Open Trades',open,false],['Closed Trades',closed,true]].map(([title,list,isClosed])=>(
              <div key={title} style={cardStyle}>
                <div style={{padding:'13px 18px 10px',borderBottom:`1px solid ${s.border}`,display:'flex',justifyContent:'space-between'}}>
                  <span style={{fontSize:13,fontWeight:600}}>{title}</span>
                  <span style={{fontSize:12,color:s.text3}}>{list.length} trade{list.length!==1?'s':''}</span>
                </div>
                <div style={{overflowX:'auto'}}>
                  <table style={{width:'100%',borderCollapse:'collapse'}}>
                    <thead><tr style={{background:s.bg2}}>
                      {(isClosed?['Opened','Closed','Ticker','Action','Entry','Exit','P&L','Pattern','Result','Notes']:['Date','Ticker','Action','Strike/Exp','Entry','Pattern','Stop','Target','Status','']).map(h=>(
                        <th key={h} style={{fontSize:10,fontWeight:600,letterSpacing:1,textTransform:'uppercase',color:s.text3,padding:'8px 12px',textAlign:'left',borderBottom:`1px solid ${s.border}`,whiteSpace:'nowrap'}}>{h}</th>
                      ))}
                    </tr></thead>
                    <tbody>
                      {list.length===0?<tr><td colSpan={10} style={{textAlign:'center',color:s.text3,padding:20,fontSize:13}}>No {title.toLowerCase()} yet</td></tr>:
                      list.map(t=>(
                        <tr key={t.id} className="hover-row" style={{borderBottom:`1px solid ${s.bg3}`}}>
                          {isClosed?<>
                            <td style={{padding:'9px 12px',fontFamily:'DM Mono,monospace',fontSize:11}}>{t.date}</td>
                            <td style={{padding:'9px 12px',fontFamily:'DM Mono,monospace',fontSize:11}}>{t.closeDate||'—'}</td>
                            <td style={{padding:'9px 12px',fontFamily:'DM Mono,monospace',fontWeight:600}}>{t.ticker}</td>
                            <td style={{padding:'9px 12px'}}><Badge text={t.action} color={t.action==='CALLS'?s.green:s.red} bg={t.action==='CALLS'?'#dcfce7':'#fee2e2'}/></td>
                            <td style={{padding:'9px 12px',fontFamily:'DM Mono,monospace',fontSize:12}}>${parseFloat(t.entry||0).toFixed(2)}</td>
                            <td style={{padding:'9px 12px',fontFamily:'DM Mono,monospace',fontSize:12}}>${t.exit?parseFloat(t.exit).toFixed(2):'—'}</td>
                            <td style={{padding:'9px 12px',fontFamily:'DM Mono,monospace',fontWeight:600,color:parseFloat(t.pnl||0)>=0?s.green:s.red}}>{parseFloat(t.pnl||0)>=0?'+':''}${t.pnl||'—'}</td>
                            <td style={{padding:'9px 12px',fontSize:12}}>{t.pattern}</td>
                            <td style={{padding:'9px 12px'}}><Badge text={t.status==='win'?'WIN':'LOSS'} color={t.status==='win'?s.green:s.red} bg={t.status==='win'?'#dcfce7':'#fee2e2'}/></td>
                            <td style={{padding:'9px 12px',fontSize:11,color:s.text2}}>{t.lesson||t.notes||'—'}</td>
                          </>:<>
                            <td style={{padding:'9px 12px',fontFamily:'DM Mono,monospace',fontSize:11}}>{t.date}</td>
                            <td style={{padding:'9px 12px',fontFamily:'DM Mono,monospace',fontWeight:600}}>{t.ticker}</td>
                            <td style={{padding:'9px 12px'}}><Badge text={t.action} color={t.action==='CALLS'?s.green:s.red} bg={t.action==='CALLS'?'#dcfce7':'#fee2e2'}/></td>
                            <td style={{padding:'9px 12px',fontSize:12,fontFamily:'DM Mono,monospace'}}>{t.strike}</td>
                            <td style={{padding:'9px 12px',fontFamily:'DM Mono,monospace',fontSize:12}}>${parseFloat(t.entry||0).toFixed(2)}</td>
                            <td style={{padding:'9px 12px',fontSize:12}}>{t.pattern}</td>
                            <td style={{padding:'9px 12px',fontSize:11,color:s.red}}>{t.stop}</td>
                            <td style={{padding:'9px 12px',fontSize:11,color:s.green}}>{t.target}</td>
                            <td style={{padding:'9px 12px'}}><span style={{background:'#dbeafe',color:s.blue,padding:'2px 9px',borderRadius:4,fontSize:11,fontWeight:600}}>OPEN</span></td>
                            <td style={{padding:'9px 12px'}}><button style={{...btnStyle('outline'),padding:'4px 10px',fontSize:11}} onClick={()=>{setCloseModal(t.id);setCloseForm({exit:'',date:new Date().toISOString().split('T')[0],lesson:''})}}>Close</button></td>
                          </>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ===== PERFORMANCE ===== */}
        {page==='performance' && (
          <div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(5,1fr)',gap:12,marginBottom:18}}>
              {[['Total Trades',closed.length,''],['Win Rate',closed.length?Math.round(wins.length/closed.length*100)+'%':'—',''],['Total P&L',(totalPnl>=0?'+':'')+'$'+totalPnl.toFixed(2),totalPnl>=0?s.green:s.red],['Avg Winner',wins.length?'+$'+(wins.reduce((a,t)=>a+parseFloat(t.pnl||0),0)/wins.length).toFixed(2):'—',s.green],['Avg Loser',closed.filter(t=>t.status==='loss').length?'$'+(closed.filter(t=>t.status==='loss').reduce((a,t)=>a+parseFloat(t.pnl||0),0)/closed.filter(t=>t.status==='loss').length).toFixed(2):'—',s.red]].map(([l,v,c])=>(
                <div key={l} style={{...cardStyle,marginBottom:0,padding:'14px 16px'}}>
                  <div style={{fontSize:10,fontWeight:600,letterSpacing:1,textTransform:'uppercase',color:s.text3,marginBottom:6}}>{l}</div>
                  <div style={{fontFamily:'DM Mono,monospace',fontSize:22,fontWeight:500,color:c||s.text}}>{v}</div>
                </div>
              ))}
            </div>
            <div style={cardStyle}>
              <div style={{padding:'13px 18px 10px',borderBottom:`1px solid ${s.border}`,fontSize:13,fontWeight:600}}>Trade History & Lessons</div>
              <div style={{overflowX:'auto'}}>
                <table style={{width:'100%',borderCollapse:'collapse'}}>
                  <thead><tr style={{background:s.bg2}}>{['Date','Ticker','Action','Pattern','Entry','Exit','P&L','Result','Lesson'].map(h=><th key={h} style={{fontSize:10,fontWeight:600,letterSpacing:1,textTransform:'uppercase',color:s.text3,padding:'8px 12px',textAlign:'left',borderBottom:`1px solid ${s.border}`,whiteSpace:'nowrap'}}>{h}</th>)}</tr></thead>
                  <tbody>
                    {[...closed].reverse().map(t=>(
                      <tr key={t.id} className="hover-row" style={{borderBottom:`1px solid ${s.bg3}`}}>
                        <td style={{padding:'9px 12px',fontFamily:'DM Mono,monospace',fontSize:11}}>{t.date}</td>
                        <td style={{padding:'9px 12px',fontFamily:'DM Mono,monospace',fontWeight:600}}>{t.ticker}</td>
                        <td style={{padding:'9px 12px'}}><Badge text={t.action} color={t.action==='CALLS'?s.green:s.red} bg={t.action==='CALLS'?'#dcfce7':'#fee2e2'}/></td>
                        <td style={{padding:'9px 12px',fontSize:12}}>{t.pattern}</td>
                        <td style={{padding:'9px 12px',fontFamily:'DM Mono,monospace',fontSize:12}}>${parseFloat(t.entry||0).toFixed(2)}</td>
                        <td style={{padding:'9px 12px',fontFamily:'DM Mono,monospace',fontSize:12}}>${t.exit?parseFloat(t.exit).toFixed(2):'—'}</td>
                        <td style={{padding:'9px 12px',fontFamily:'DM Mono,monospace',fontWeight:600,color:parseFloat(t.pnl||0)>=0?s.green:s.red}}>{parseFloat(t.pnl||0)>=0?'+':''}${t.pnl}</td>
                        <td style={{padding:'9px 12px'}}><Badge text={t.status==='win'?'✓ WIN':'✗ LOSS'} color={t.status==='win'?s.green:s.red} bg={t.status==='win'?'#dcfce7':'#fee2e2'}/></td>
                        <td style={{padding:'9px 12px',fontSize:11,color:s.text2}}>{t.lesson||'—'}</td>
                      </tr>
                    ))}
                    {closed.length===0&&<tr><td colSpan={9} style={{textAlign:'center',color:s.text3,padding:20}}>No closed trades yet</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Close Trade Modal */}
      {closeModal && (
        <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.4)',zIndex:999,display:'flex',alignItems:'center',justifyContent:'center'}}>
          <div style={{background:'#fff',borderRadius:12,padding:28,width:400,boxShadow:'0 20px 60px rgba(0,0,0,0.2)'}}>
            <div style={{fontSize:16,fontWeight:700,marginBottom:18}}>Close Trade</div>
            {[['Exit Price','exit','number','0.00'],['Close Date','date','date',''],['Lesson / Notes','lesson','text','What worked or did not?']].map(([l,k,t,ph])=>(
              <div key={k} style={{marginBottom:14}}><div style={{fontSize:11,fontWeight:600,letterSpacing:0.8,textTransform:'uppercase',color:s.text3,marginBottom:5}}>{l}</div>
              <input style={inputStyle} type={t} placeholder={ph} value={closeForm[k]} onChange={e=>setCloseForm(f=>({...f,[k]:e.target.value}))}/></div>
            ))}
            <div style={{display:'flex',gap:10,marginTop:4}}>
              <button style={btnStyle()} onClick={closeTrade}>Close Trade</button>
              <button style={btnStyle('outline')} onClick={()=>setCloseModal(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
