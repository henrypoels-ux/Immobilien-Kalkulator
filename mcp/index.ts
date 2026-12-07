// @ts-nocheck
// Immobilien-Kalkulator – MCP-Server (Streamable HTTP, JSON-RPC 2.0)
// Zugriff nur mit ?key=<Token>; Daten über die RPC-Funktionen immo_mcp_get / immo_mcp_put_property.
const RPC = 'https://tihbucyrlmjvsqsognid.supabase.co/rest/v1/rpc/';
const APIKEY = 'sb_publishable_VjS9AAzqtdrLYzJRP1GoTQ_Gm4n6La3';
const APP_URL = 'https://henrypoels-ux.github.io/Immobilien-Kalkulator/';

/* ===== Rechenkern (1:1 aus index.html) ===== */
const DEFAULTS = {
  address:'Musterstr. 11, 12345 Musterstadt', kuerzel:'', buyDate:'2025-01-01', objektArt:'etw',
  wohnflaeche:31, stellplaetze:1, kaufpreis:55000,
  maklerPct:3.57, notarPct:1.5, grundbuchPct:0.5, grunderwerbPct:6.5, sonstigeNkPct:0,
  investitionen:[
    {name:'Küche', kosten:2500, aktivieren:true, wertsteigerung:4000},
    {name:'Sonstiges', kosten:0, aktivieren:true, wertsteigerung:0},
  ],
  mietModus:'qm', mietBetrag:11, mietProQm:11, stellplatzMiete:45, sonstigesMiete:0,
  mietErweitert:false, einheiten:[],
  afaSatz:2, afaModus:'linear', degAfaSatz:5, gebaeudeAnteil:75, grenzsteuersatz:42, steuerStruktur:'privat', gmbhSteuersatz:15.83,
  hausgeldUml:90, grundsteuer:9, sonstigesUml:0,
  hausgeldNichtUml:49, wegRuecklage:23, instandQm:10, kalkMietausfall:3, sonstigesNichtUml:0,
  kostensteigerung:2, mietsteigerung:3, wertsteigerung:2,
  dl1AnteilPct:80, dl1Modus:'pct', dl1Betrag:80, dl1Zins:3.5, dl1Tilgung:2, dl1Zinsbindung:0, dl1Anschlusszins:4,
  dl2Summe:10000, dl2Aktiv:true, dl2Modus:'abs', dl2Betrag:10000, dl2Zins:2, dl2Tilgung:8, dl2Zinsbindung:0, dl2Anschlusszins:4,
  hochrechnungJahr:2034, jahre:50,
  sonder1:[], sonder2:[],
};
const N = v => (typeof v==='number'?v:(parseFloat(String(v).replace(/\./g,'').replace(',','.').replace(/[^0-9.\-]/g,''))||0));
const sum = a => a.reduce((x,y)=>x+y,0);
function _za(bindung, anschluss){const arr=[];const b=Math.round(N(bindung));if(b>0&&anschluss!=null&&anschluss!=='')arr[b]=N(anschluss);return arr;}
function amortize(principal, zins, tilg, years, sonder=[], zinsAend=[]){
  const annuitaet = principal*(zins+tilg); const rows=[]; let restAnfang=principal, rate=zins;
  for(let t=0;t<years;t++){
    if(zinsAend[t]!=null && zinsAend[t]!=='') rate=N(zinsAend[t])/100;
    const zinsen=rate*restAnfang;
    let tilgung = t===0 ? tilg*principal : Math.max(annuitaet-zinsen,0);
    tilgung=Math.min(restAnfang,tilgung);
    const sonderT=N(sonder[t]||0);
    const restEnde=Math.max(restAnfang-tilgung-sonderT,0);
    rows.push({t,restAnfang,rate,zinsen,tilgung,sonder:sonderT,restEnde,annuitaet});
    restAnfang=restEnde;
  }
  return rows;
}
function volltilgungJahr(rows, buyYear){
  if(rows[0].restAnfang<=0) return null;
  for(const r of rows) if(r.restEnde<=0.005) return buyYear+r.t;
  return null;
}
// AfA-Plan: 'linear' (Bestand) oder 'degressiv' (Neubau, % auf Restbuchwert, Wechsel zur linearen AfA)
function afaSchedule(basis, modus, linSatz, degSatz, years){
  const arr=[]; let rest=basis;
  const linRate=(linSatz||0)/100;
  if(modus!=='degressiv'){
    for(let t=0;t<years;t++){const a=Math.min(linRate*basis, Math.max(rest,0)); arr.push(a); rest=Math.max(rest-a,0);}
    return arr;
  }
  const degRate=(degSatz||0)/100;
  const nutzungsdauer = linRate>0 ? Math.round(1/linRate) : 50;
  let switched=false;
  for(let t=0;t<years;t++){
    if(rest<=0){arr.push(0);continue;}
    const remYears=Math.max(nutzungsdauer-t,1);
    const linAlt=rest/remYears;
    const deg=degRate*rest;
    let a = (!switched && deg>=linAlt) ? deg : (switched=true, linAlt);
    a=Math.min(a, rest); arr.push(a); rest=Math.max(rest-a,0);
  }
  return arr;
}
function calc(input){
  const inp=Object.assign({},DEFAULTS,input);
  const KP=N(inp.kaufpreis); let WF=N(inp.wohnflaeche);
  const buyYear=new Date(inp.buyDate).getFullYear()||2025;
  const nkPct={makler:inp.maklerPct/100,notar:inp.notarPct/100,grundbuch:inp.grundbuchPct/100,grunderwerb:inp.grunderwerbPct/100,sonstige:inp.sonstigeNkPct/100};
  const nkEur={}; let nkSummePct=0,nkSummeEur=0;
  for(const k in nkPct){nkEur[k]=nkPct[k]*KP; nkSummePct+=nkPct[k]; nkSummeEur+=nkEur[k];}
  const invs=inp.investitionen||[];
  const investKosten=sum(invs.map(i=>N(i.kosten)));
  const investWert=sum(invs.map(i=>N(i.wertsteigerung)));
  let investAktiviert=sum(invs.filter(i=>i.aktivieren).map(i=>N(i.kosten)));
  let investSofort=sum(invs.filter(i=>!i.aktivieren).map(i=>N(i.kosten)));
  const gebAnteil=inp.gebaeudeAnteil/100;
  const grenze15=0.15*gebAnteil*(KP+nkSummeEur)*1.19;
  // 15%-Grenze (anschaffungsnahe Herstellungskosten, §6 Abs.1 Nr.1a EStG): Instandsetzung in den ersten 3 Jahren > 15 % → aktivieren
  const ueber15=(investSofort+investAktiviert)>grenze15 && investSofort>0;
  if(ueber15){investAktiviert+=investSofort;investSofort=0;}
  const afaBasis=gebAnteil*(KP+nkSummeEur)+investAktiviert;
  const istMFH=inp.objektArt==='mfh';
  const gesamtInvest=KP+nkSummeEur+investKosten;
  const neuerWert=KP+investWert;
  const erweitert=!!inp.mietErweitert && Array.isArray(inp.einheiten) && inp.einheiten.length>0;
  let kaltGesamt, effSteig, unitMonthly=[], unitSteig=[];
  if(erweitert){
    inp.einheiten.forEach(u=>{const m=u.modus==='qm'?N(u.betrag)*N(u.flaeche):N(u.betrag);unitMonthly.push(m);unitSteig.push(N(u.steigerung));});
    WF=sum(inp.einheiten.map(u=>N(u.flaeche)));
    kaltGesamt=sum(unitMonthly);
    const tot=sum(unitMonthly); effSteig=tot?unitMonthly.reduce((s,m,j)=>s+m*unitSteig[j],0)/tot:N(inp.mietsteigerung);
  } else {
    const _mModus=inp.mietModus||'qm';
    const _mBetrag=inp.mietBetrag!=null?N(inp.mietBetrag):N(inp.mietProQm);
    kaltGesamt=_mModus==='monat'?_mBetrag:(_mModus==='jahr'?_mBetrag/12:WF*_mBetrag);
    effSteig=N(inp.mietsteigerung);
  }
  const nettokaltmiete=kaltGesamt+N(inp.stellplatzMiete)+N(inp.sonstigesMiete);
  const umlSumme=N(inp.hausgeldUml)+N(inp.grundsteuer)+N(inp.sonstigesUml);
  const warmmiete=nettokaltmiete+umlSumme;
  const instandEigen=WF*N(inp.instandQm)/12;
  const kalkMietausfallEur=inp.kalkMietausfall/100*warmmiete;
  const nichtUmlSumme=N(inp.hausgeldNichtUml)+instandEigen+kalkMietausfallEur+N(inp.sonstigesNichtUml);
  const bewirtGesamt=umlSumme+nichtUmlSumme;
  const empfohleneInstand=((gebAnteil*KP)*(1/80*1.5)-12*N(inp.wegRuecklage))/WF;
  // --- Darlehen (absolut oder % vom Kaufpreis; Darlehen 2 abschaltbar) ---
  const dl1Modus=inp.dl1Modus||'pct';
  const dl1Betrag=inp.dl1Betrag!=null?N(inp.dl1Betrag):N(inp.dl1AnteilPct);
  const dl1=dl1Modus==='abs'?dl1Betrag:dl1Betrag/100*KP;
  const dl2Aktiv=inp.dl2Aktiv!==false;
  const dl2Modus=inp.dl2Modus||'abs';
  const dl2Betrag=inp.dl2Betrag!=null?N(inp.dl2Betrag):N(inp.dl2Summe);
  const dl2=!dl2Aktiv?0:(dl2Modus==='abs'?dl2Betrag:dl2Betrag/100*KP);
  const dlGesamt=dl1+dl2; const ek=gesamtInvest-dlGesamt;
  const z1=inp.dl1Zins/100,t1=inp.dl1Tilgung/100,z2=inp.dl2Zins/100,t2=inp.dl2Tilgung/100;
  const kd1=(z1+t1)*dl1/12, kd2=(z2+t2)*dl2/12;
  const zinsGew=dlGesamt?(z1*dl1+z2*dl2)/dlGesamt:0;
  const tilgGew=dlGesamt?(t1*dl1+t2*dl2)/dlGesamt:0;
  const kdGesamt=kd1+kd2;
  const steuersatz=(inp.steuerStruktur==='gmbh'?N(inp.gmbhSteuersatz):N(inp.grenzsteuersatz))/100;
  const years=inp.jahre||50;
  const afaArr=afaSchedule(afaBasis, inp.afaModus||'linear', N(inp.afaSatz), N(inp.degAfaSatz), years);
  const afaJahr=afaArr[0], afaMonat=afaArr[0]/12;
  const za1=_za(inp.dl1Zinsbindung,inp.dl1Anschlusszins);
  const za2=_za(inp.dl2Zinsbindung,inp.dl2Anschlusszins);
  const a1=amortize(dl1,z1,t1,years,inp.sonder1,za1);
  const a2=amortize(dl2,z2,t2,years,inp.sonder2,za2);
  const stSon=N(inp.stellplatzMiete)+N(inp.sonstigesMiete);
  const series=[];
  for(let t=0;t<years;t++){
    const nkm=erweitert
      ? unitMonthly.reduce((s,m,j)=>s+m*Math.pow(1+unitSteig[j]/100,t),0)+stSon*Math.pow(1+effSteig/100,t)
      : nettokaltmiete*Math.pow(1+inp.mietsteigerung/100,t);
    const uf=umlSumme*Math.pow(1+inp.kostensteigerung/100,t);
    const wm=nkm+uf;
    const wertAnfang=neuerWert*Math.pow(1+inp.wertsteigerung/100,t);
    const wertImJahr=wertAnfang*(inp.wertsteigerung/100);
    const wertEnde=wertAnfang+wertImJahr;
    const afa=afaArr[t];
    const restAnfang=a1[t].restAnfang+a2[t].restAnfang;
    const restEnde=a1[t].restEnde+a2[t].restEnde;
    const zinsen=a1[t].zinsen+a2[t].zinsen;
    const tilgung=a1[t].tilgung+a1[t].sonder+a2[t].tilgung+a2[t].sonder;
    const bewirtT=(bewirtGesamt-kalkMietausfallEur)*Math.pow(1+inp.kostensteigerung/100,t)+inp.kalkMietausfall/100*wm;
    const cfOpMonat=wm-bewirtT-zinsen/12-tilgung/12;
    const bewirtSteuerT=(bewirtGesamt-(istMFH?0:instandEigen)-kalkMietausfallEur)*Math.pow(1+inp.kostensteigerung/100,t);
    const zvCf=wm-bewirtSteuerT-zinsen/12-afa/12-(t===0?investSofort/12:0);
    const steuerMonat=steuersatz*zvCf;
    const cfNachSteuerMonat=cfOpMonat-steuerMonat;
    series.push({jahr:buyYear+t,t,nkm,uf,wm,wertAnfang,wertEnde,wertImJahr,afa,restAnfang,restEnde,
      restAnfang1:a1[t].restAnfang,restAnfang2:a2[t].restAnfang,restEnde1:a1[t].restEnde,restEnde2:a2[t].restEnde,
      zinsen,tilgung,cfOpMonat,steuerMonat,cfNachSteuerMonat,nettovermoegenAnfang:wertAnfang-restAnfang});
  }
  const nkmPa=12*nettokaltmiete;
  const brutto=KP?nkmPa/KP:0;
  const faktor=nkmPa?KP/nkmPa:0;
  const netto=gesamtInvest?(nkmPa-12*nichtUmlSumme)/gesamtInvest:0;
  const cfZins=-(z1*dl1+z2*dl2)/12, cfTilg=-tilgGew*dlGesamt/12;
  const cfOperativ=warmmiete-bewirtGesamt+cfZins+cfTilg;
  const stBewirt=-(bewirtGesamt-(istMFH?0:instandEigen)-kalkMietausfallEur);
  const zvCf0=warmmiete+stBewirt+cfZins-afaMonat;
  const steuer0=steuersatz*zvCf0;
  const cfNachSteuer=cfOperativ-steuer0;
  const wertImJahr0=series[0].wertImJahr;
  const vermZuwachs=12*((-cfTilg)+cfNachSteuer)+wertImJahr0;
  const vermZuwachsOhneWert=vermZuwachs-wertImJahr0;
  const ekRendite=ek>0?vermZuwachs/ek:null;
  const ekRenditeOhneWert=ek>0?vermZuwachsOhneWert/ek:null;
  const vollI=volltilgungJahr(a1,buyYear), vollII=dl2?volltilgungJahr(a2,buyYear):null;
  let kumCf=0,breakEven=null;
  for(const s of series){kumCf+=s.cfNachSteuerMonat*12; if(breakEven===null&&kumCf>=0)breakEven=s.jahr;}
  const ty=Math.max(0,Math.min(years-1,(inp.hochrechnungJahr|0)-buyYear));
  const sf=series[ty];
  const fZins=-sf.zinsen/12, fTilg=-sf.tilgung/12;
  const fBewirt=-((bewirtGesamt-kalkMietausfallEur)*Math.pow(1+inp.kostensteigerung/100,ty)+inp.kalkMietausfall/100*sf.wm);
  const fCfOperativ=sf.wm+fBewirt+fZins+fTilg;
  const fStBewirt=-(bewirtGesamt-(istMFH?0:instandEigen)-kalkMietausfallEur)*Math.pow(1+inp.kostensteigerung/100,ty);
  const fZvCf=sf.wm+fStBewirt+fZins-sf.afa/12;
  const fSteuer=steuersatz*fZvCf;
  const fCfNachSteuer=fCfOperativ-fSteuer;
  const fBrutto=KP?(sf.nkm*12)/KP:0;
  const zinsBreakEven=sf.restAnfang?(-(fZins-fCfNachSteuer/(1-steuersatz)))*12/sf.restAnfang:null;
  return {inp,buyYear,KP,WF,
    nk:{pct:nkPct,eur:nkEur,summePct:nkSummePct,summeEur:nkSummeEur},
    invest:{kosten:investKosten,wert:investWert,aktiviert:investAktiviert,sofort:investSofort,steuerSofort:steuersatz*investSofort,ueber15,grenze15,neuerWert},istMFH,
    afaBasis,gesamtInvest,steuersatz,steuerStruktur:inp.steuerStruktur||'privat',afaModus:inp.afaModus||'linear',erweitert,effSteig,
    miete:{kaltGesamt,nettokaltmiete,umlSumme,warmmiete},
    bewirt:{umlSumme,instandEigen,kalkMietausfallEur,nichtUmlSumme,gesamt:bewirtGesamt,empfohleneInstand,hausgeldNichtUml:N(inp.hausgeldNichtUml),sonstigesNichtUml:N(inp.sonstigesNichtUml)},
    fin:{dl1,dl2,dl2Aktiv,dlGesamt,ek,zinsGew,tilgGew,kd1,kd2,kdGesamt,vollI,vollII},
    afa:{jahr:afaJahr,monat:afaMonat},
    kpiNow:{nkmPa,brutto,faktor,netto,warmmiete,bewirtGesamt,cfZins,cfTilg,cfOperativ,zvCf0,steuer0,cfNachSteuer,vermZuwachs,vermZuwachsOhneWert,ekRendite,ekRenditeOhneWert,breakEven},
    kpiFuture:{ty,jahr:buyYear+ty,nkm:sf.nkm,nkmPa:sf.nkm*12,wm:sf.wm,wert:sf.wertEnde,wertProQm:sf.wertEnde/WF,brutto:fBrutto,cfOperativ:fCfOperativ,cfNachSteuer:fCfNachSteuer,steuer:fSteuer,restschuld:sf.restEnde,nettovermoegen:sf.wertEnde-sf.restEnde,zinsBreakEven,fZins,fTilg,fBewirt},
    series};
}


/* ===== Server-Logik ===== */
async function rpc(fn, body) {
  const r = await fetch(RPC + fn, { method: 'POST', headers: { apikey: APIKEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error('Datenbank HTTP ' + r.status);
  const j = await r.json();
  if (j.error) throw new Error(j.error === 'token' ? 'Zugangsschlüssel ungültig' : j.error === 'locked' ? 'Zu viele Fehlversuche, bitte 15 Minuten warten' : 'Datenbankfehler: ' + j.error);
  return j;
}
const r2 = (v, d = 2) => (v == null || isNaN(v)) ? null : Math.round(v * Math.pow(10, d)) / Math.pow(10, d);
function kpis(inputs) {
  const m = calc(inputs); const k = m.kpiNow, f = m.kpiFuture;
  return {
    kaufpreis: r2(m.KP, 0), wohnflaeche_m2: r2(m.WF), kaufpreis_pro_m2: r2(m.WF ? m.KP / m.WF : null, 0),
    kaufnebenkosten: r2(m.nk.summeEur, 0), gesamtinvestition: r2(m.gesamtInvest, 0), darlehen: r2(m.fin.dlGesamt, 0), eigenkapital: r2(m.fin.ek, 0),
    nettokaltmiete_monat: r2(m.miete.nettokaltmiete), nettokaltmiete_jahr: r2(k.nkmPa, 0), miete_pro_m2: r2(m.WF ? m.miete.kaltGesamt / m.WF : null),
    bruttomietrendite_pct: r2(k.brutto * 100), nettomietrendite_pct: r2(k.netto * 100), kaufpreisfaktor: r2(k.faktor, 1),
    cashflow_operativ_monat: r2(k.cfOperativ), cashflow_nach_steuer_monat: r2(k.cfNachSteuer),
    eigenkapitalrendite_pct: k.ekRendite == null ? null : r2(k.ekRendite * 100, 1), vermoegenszuwachs_jahr: r2(k.vermZuwachs, 0),
    break_even_jahr: k.breakEven, kapitaldienst_monat: r2(m.fin.kdGesamt),
    einmalige_steuerersparnis_jahr1: r2(m.invest.steuerSofort, 0), ueber_15pct_grenze: m.invest.ueber15,
    kaufpreis_fuer_faktor_20: r2(k.nkmPa * 20, 0), kaufpreis_fuer_faktor_18: r2(k.nkmPa * 18, 0),
    prognose: { jahr: f.jahr, wert: r2(f.wert, 0), restschuld: r2(f.restschuld, 0), nettovermoegen: r2(f.nettovermoegen, 0), cashflow_nach_steuer_monat: r2(f.cfNachSteuer), break_even_zinssatz_pct: f.zinsBreakEven == null ? null : r2(f.zinsBreakEven * 100) },
  };
}
function baseInputs() {
  const y = new Date().getFullYear();
  return Object.assign(JSON.parse(JSON.stringify(DEFAULTS)), {
    address: '', kuerzel: '', buyDate: new Date().toISOString().slice(0, 10), objektArt: 'mfh', wohnflaeche: 0, stellplaetze: 0, kaufpreis: 0,
    investitionen: [], mietModus: 'monat', mietBetrag: 0, mietProQm: 0, stellplatzMiete: 0, sonstigesMiete: 0, mietErweitert: false, einheiten: [],
    hausgeldUml: 0, grundsteuer: 0, sonstigesUml: 0, hausgeldNichtUml: 0, wegRuecklage: 0, sonstigesNichtUml: 0,
    dl2Aktiv: false, dl2Betrag: 0, dl2Summe: 0, hochrechnungJahr: y + 10, notizen: '',
  });
}
function cleanInputs(inp) {
  const out = {};
  for (const k in (inp || {})) { if (k in DEFAULTS || k === 'notizen' || k === 'mietProQm') out[k] = inp[k]; }
  if (Array.isArray(out.einheiten) && out.einheiten.length) {
    out.mietErweitert = true;
    out.einheiten = out.einheiten.map((u, i) => ({ name: u.name || ('Einheit ' + (i + 1)), modus: u.modus === 'qm' ? 'qm' : 'gesamt', betrag: +u.betrag || 0, flaeche: +u.flaeche || 0, steigerung: u.steigerung == null ? (inp.mietsteigerung ?? 2) : +u.steigerung }));
  }
  if (Array.isArray(out.investitionen)) out.investitionen = out.investitionen.map(x => ({ name: x.name || 'Investition', kosten: +x.kosten || 0, aktivieren: x.aktivieren !== false, wertsteigerung: +x.wertsteigerung || 0 }));
  return out;
}
const summary = p => ({ id: p.id, name: p.name, adresse: p.inputs?.address || '', geaendert: p.updated ? new Date(p.updated).toISOString() : null, kennzahlen: (() => { try { const k = kpis(p.inputs); return { kaufpreis: k.kaufpreis, faktor: k.kaufpreisfaktor, brutto_pct: k.bruttomietrendite_pct, cf_nach_steuer_monat: k.cashflow_nach_steuer_monat }; } catch { return null; } })() });

const INPUT_DOC = {
  type: 'object', additionalProperties: true,
  description: 'Eingabewerte des Kalkulators. Nur bekannte/geschätzte Felder angeben, Rest bleibt Standard. Zahlen als Zahl (Punkt als Dezimaltrenner), Prozent als Prozentzahl (6.5 = 6,5 %). Monatsbeträge in €.',
  properties: {
    address: { type: 'string', description: 'Adresse, z. B. "Maasstraße 135, 47638 Straelen"' },
    objektArt: { type: 'string', enum: ['etw', 'mfh'], description: 'etw = Eigentumswohnung (WEG-Hausgeld), mfh = ganzes Haus/Mehrfamilienhaus' },
    buyDate: { type: 'string', description: 'geplantes Kaufdatum YYYY-MM-DD' },
    kaufpreis: { type: 'number', description: 'Kaufpreis €' },
    wohnflaeche: { type: 'number', description: 'Wohn-/Nutzfläche gesamt m² (bei einheiten wird sie aus den Einheiten summiert)' },
    stellplaetze: { type: 'number' },
    maklerPct: { type: 'number', description: 'Käuferprovision % inkl. MwSt. (z. B. 3.57 oder 5.95)' },
    notarPct: { type: 'number', description: 'Standard 1.5' }, grundbuchPct: { type: 'number', description: 'Standard 0.5' },
    grunderwerbPct: { type: 'number', description: 'Grunderwerbsteuer %, NRW 6.5' }, sonstigeNkPct: { type: 'number' },
    investitionen: { type: 'array', description: 'Anfängliche Investitionen/Sanierung', items: { type: 'object', properties: { name: { type: 'string' }, kosten: { type: 'number' }, aktivieren: { type: 'boolean', description: 'true = über AfA, false = sofort abziehbarer Erhaltungsaufwand' }, wertsteigerung: { type: 'number', description: 'Werterhöhung € durch die Maßnahme' } } } },
    mietModus: { type: 'string', enum: ['qm', 'monat', 'jahr'], description: 'Einfacher Modus: Bedeutung von mietBetrag' },
    mietBetrag: { type: 'number', description: 'Kaltmiete Wohnfläche: €/m² (qm), €/Monat gesamt (monat) oder €/Jahr (jahr). Bei einheiten nicht nötig.' },
    einheiten: { type: 'array', description: 'Mieteinheiten einzeln (für MFH empfohlen). Aktiviert den erweiterten Mietmodus.', items: { type: 'object', properties: { name: { type: 'string', description: 'z. B. "EG links (Zeitarbeit X, Staffel)"' }, flaeche: { type: 'number', description: 'm²' }, modus: { type: 'string', enum: ['gesamt', 'qm'] }, betrag: { type: 'number', description: 'Kaltmiete €/Monat (gesamt) oder €/m² (qm)' }, steigerung: { type: 'number', description: 'Mietsteigerung % p.a. dieser Einheit' } } } },
    stellplatzMiete: { type: 'number', description: '€/Monat gesamt für Garagen/Stellplätze' }, sonstigesMiete: { type: 'number', description: 'sonstige Mieteinnahmen €/Monat' },
    hausgeldUml: { type: 'number', description: 'ETW: umlagefähiges Hausgeld; MFH: umlagefähige Betriebskosten €/Monat' },
    grundsteuer: { type: 'number', description: '€/Monat' }, sonstigesUml: { type: 'number' },
    hausgeldNichtUml: { type: 'number', description: 'ETW: nicht umlagef. Hausgeld; MFH: Verwaltung + sonstige nicht umlagef. Kosten €/Monat (Verwaltung MFH ca. 25–30 €/WE)' },
    wegRuecklage: { type: 'number', description: 'nur ETW: davon WEG-Rücklage €/Monat' },
    instandQm: { type: 'number', description: 'Instandhaltung €/m² pro Jahr (Bestand ca. 10–15, Altbau/Sanierungsstau mehr)' },
    kalkMietausfall: { type: 'number', description: 'kalk. Mietausfall % (Standard 3, Risiko-Mieter höher)' }, sonstigesNichtUml: { type: 'number' },
    gebaeudeAnteil: { type: 'number', description: 'Gebäudeanteil am Kaufpreis % (Standard 75, ländlich eher 80)' },
    afaModus: { type: 'string', enum: ['linear', 'degressiv'] }, afaSatz: { type: 'number', description: 'Baujahr ab 1925: 2, vor 1925: 2.5, Neubau ab 2023: 3' },
    steuerStruktur: { type: 'string', enum: ['privat', 'gmbh'] }, grenzsteuersatz: { type: 'number' },
    mietsteigerung: { type: 'number' }, kostensteigerung: { type: 'number' }, wertsteigerung: { type: 'number' },
    dl1Modus: { type: 'string', enum: ['pct', 'abs'] }, dl1Betrag: { type: 'number', description: '% vom Kaufpreis (pct) oder € (abs)' },
    dl1Zins: { type: 'number' }, dl1Tilgung: { type: 'number' }, dl1Zinsbindung: { type: 'number', description: 'Jahre' }, dl1Anschlusszins: { type: 'number' },
    dl2Aktiv: { type: 'boolean' }, dl2Modus: { type: 'string', enum: ['pct', 'abs'] }, dl2Betrag: { type: 'number' }, dl2Zins: { type: 'number' }, dl2Tilgung: { type: 'number' },
    hochrechnungJahr: { type: 'number', description: 'Prognosejahr' },
    notizen: { type: 'string', description: 'Freitext: Quelle/Makler/Exposé-Datum, Baujahr, Zustand, Mieterstruktur, Besonderheiten, getroffene Annahmen' },
  },
};
const TOOLS = [
  { name: 'immo_liste', description: 'Listet alle Objekte im Immobilien-Kalkulator mit ID und Kernkennzahlen. Vor dem Anlegen aufrufen, um Dubletten zu vermeiden.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
  { name: 'immo_details', description: 'Liefert alle Eingabewerte und berechneten Kennzahlen eines Objekts.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }, annotations: { readOnlyHint: true } },
  { name: 'immo_berechnen', description: 'Rechnet Kennzahlen für beliebige Eingaben, ohne zu speichern (z. B. Szenarien, maximaler Kaufpreis). Optional auf Basis eines bestehenden Objekts (basis_id) mit Änderungen.', inputSchema: { type: 'object', properties: { basis_id: { type: 'string' }, inputs: INPUT_DOC }, required: ['inputs'] }, annotations: { readOnlyHint: true } },
  { name: 'immo_anlegen', description: 'Legt ein neues Objekt an (z. B. aus Exposé/Foto) und gibt ID, Kennzahlen und App-Link zurück. Erscheint sofort in der App.', inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'Kurzname, z. B. "MFH Straelen Maasstr. 135"' }, inputs: INPUT_DOC }, required: ['name', 'inputs'] } },
  { name: 'immo_aktualisieren', description: 'Ändert ein bestehendes Objekt. inputs werden feldweise übernommen (nicht genannte Felder bleiben). Arrays (einheiten, investitionen) werden komplett ersetzt.', inputSchema: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, inputs: INPUT_DOC }, required: ['id'] } },
];

async function callTool(name, args, key) {
  if (name === 'immo_berechnen') {
    let base = baseInputs();
    if (args.basis_id) { const d = await rpc('immo_mcp_get', { p_token: key }); const p = (d.data?.properties || []).find(x => x.id === args.basis_id); if (!p) throw new Error('Objekt nicht gefunden'); base = Object.assign({}, DEFAULTS, p.inputs); }
    const inp = Object.assign(base, cleanInputs(args.inputs));
    return { kennzahlen: kpis(inp) };
  }
  const d = await rpc('immo_mcp_get', { p_token: key });
  const props = d.data?.properties || [];
  if (name === 'immo_liste') return { anzahl: props.length, objekte: props.map(summary), app: APP_URL };
  if (name === 'immo_details') { const p = props.find(x => x.id === args.id); if (!p) throw new Error('Objekt nicht gefunden'); return { id: p.id, name: p.name, inputs: p.inputs, kennzahlen: kpis(p.inputs) }; }
  if (name === 'immo_anlegen') {
    const inputs = Object.assign(baseInputs(), cleanInputs(args.inputs));
    if (!inputs.address) inputs.address = args.name;
    const now = Date.now();
    const prop = { id: 'p' + now + Math.random().toString(36).slice(2, 6), name: String(args.name || 'Neue Immobilie').slice(0, 80), created: now, updated: now, inputs };
    await rpc('immo_mcp_put_property', { p_token: key, p_prop: prop });
    return { angelegt: true, id: prop.id, name: prop.name, kennzahlen: kpis(inputs), app: APP_URL };
  }
  if (name === 'immo_aktualisieren') {
    const p = props.find(x => x.id === args.id); if (!p) throw new Error('Objekt nicht gefunden');
    p.inputs = Object.assign({}, p.inputs, cleanInputs(args.inputs || {}));
    if (args.name) p.name = String(args.name).slice(0, 80);
    p.updated = Date.now();
    await rpc('immo_mcp_put_property', { p_token: key, p_prop: p });
    return { aktualisiert: true, id: p.id, name: p.name, kennzahlen: kpis(p.inputs), app: APP_URL };
  }
  throw new Error('Unbekanntes Werkzeug: ' + name);
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS, DELETE' };
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

async function handle(msg, key) {
  const { id, method, params } = msg;
  if (id === undefined || id === null) return null; // Notification
  try {
    if (method === 'initialize') return { jsonrpc: '2.0', id, result: { protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'immobilien-kalkulator', version: '1.0.0' }, instructions: 'Immobilien-Kalkulator von Henry Poels. Objekte aus Exposés/Fotos mit immo_anlegen erfassen (vorher immo_liste gegen Dubletten). Annahmen in notizen dokumentieren. Kennzahlen kommen aus demselben Rechenkern wie die App.' } };
    if (method === 'ping') return { jsonrpc: '2.0', id, result: {} };
    if (method === 'tools/list') return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
    if (method === 'tools/call') {
      try { const out = await callTool(params?.name, params?.arguments || {}, key); return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(out, null, 1) }], structuredContent: out } }; }
      catch (e) { return { jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text: 'Fehler: ' + e.message }] } }; }
    }
    if (method === 'resources/list') return { jsonrpc: '2.0', id, result: { resources: [] } };
    if (method === 'prompts/list') return { jsonrpc: '2.0', id, result: { prompts: [] } };
    return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } };
  } catch (e) { return { jsonrpc: '2.0', id, error: { code: -32603, message: String(e.message || e) } }; }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const url = new URL(req.url);
  const key = url.searchParams.get('key') || '';
  if (key.length < 20) return json({ error: 'key fehlt' }, 401);
  if (req.method === 'GET') return new Response('Method Not Allowed', { status: 405, headers: CORS });
  if (req.method === 'DELETE') return new Response(null, { status: 200, headers: CORS });
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: CORS });
  let body; try { body = await req.json(); } catch { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400); }
  if (Array.isArray(body)) { const res = (await Promise.all(body.map(m => handle(m, key)))).filter(Boolean); return res.length ? json(res) : new Response(null, { status: 202, headers: CORS }); }
  const res = await handle(body, key);
  return res ? json(res) : new Response(null, { status: 202, headers: CORS });
});
