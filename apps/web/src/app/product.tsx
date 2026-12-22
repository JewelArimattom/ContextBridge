"use client";
import { Current } from "./current";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

export function SiteHeader({children}:{children:ReactNode}) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        toggle.current?.focus();
      }
    }
    document.body.classList.add("nav-locked");
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.classList.remove("nav-locked");
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);
  return <header className={`nav nav--cards${open ? " is-open" : ""}`} onClick={event => {
    if (open && (event.target as Element).closest("a")) setOpen(false);
  }}>
    <div className="wrap nav__bar">
      {children}
      <button ref={toggle} className="nav__toggle" type="button" aria-expanded={open}
        aria-label="Menu" onClick={() => setOpen(!open)}>
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          <path d={open ? "M4 4l12 12M16 4L4 16" : "M2 6h16M2 14h16"} stroke="currentColor" strokeWidth="1.6"/>
        </svg>
      </button>
    </div>
  </header>;
}

export function Navigation({links}:{links:string[][]}) {
  const [current, setCurrent] = useState("");
  useEffect(() => {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) setCurrent(entry.target.id);
    }, {threshold:0.48});
    document.querySelectorAll("main > section").forEach(section => observer.observe(section));
    return () => observer.disconnect();
  }, []);
  return <nav className="nav__links" aria-label="Main">
    {links.map(([name,id])=><div key={id} className="nav__item">
      <a className="nav__link" aria-current={current===id?"location":undefined} href={"#"+id}>{name}</a>
    </div>)}
  </nav>;
}

const apps = ["ChatGPT", "Claude", "Gemini", "DeepSeek"];
const icons = ["openai", "claude", "gemini", "deepseek"];
function Provider({id}:{id:number}){
  return <img src={"/assets/icons/"+icons[id]+".svg"} width="26" height="26" alt=""/>;
}
const paths = {
  folder:"M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z",
  chat:"M5 4h14q2 0 2 2v10q0 2-2 2H9l-6 3V6q0-2 2-2Z",
  memory:"M5 5a2 2 0 0 1 2-2h10q2 0 2 2v16l-7-5-7 5Z",
  transfer:"M3 7h18l-4-4M21 17H3l4 4",
  check:"m4 12 5 5L20 6",
  arrow:"M3 12h18m-7-7 7 7-7 7",
  down:"m6 9 6 6 6-6",
  plus:"M12 4v16M4 12h16",
  lock:"M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3",
};
function Icon({name}:{name:keyof typeof paths}){
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" fill="none"><path d={paths[name]}/></svg>
}

function Picker({label,id,onPick}:{label:string,id:number,onPick:(value:number)=>void}){
  return <label className="picker"><span>{label}</span>
    <span className="provider"><Provider id={id}/><Icon name="down"/>
    <select aria-label={label} value={id} onChange={e=>onPick(Number(e.target.value))}>
      {apps.map((app,i)=><option key={app} value={i}>{app}</option>)}
    </select></span></label>
}
function useExampleState(){
  const [from,setFrom]=useState(0),[to,setTo]=useState(1);
  return {from,to,setFrom,setTo};
}
const ExampleContext = createContext<ReturnType<typeof useExampleState> | null>(null);
export function TransferExample({children}:{children:ReactNode}){
  const example=useExampleState();
  return <ExampleContext.Provider value={example}>{children}</ExampleContext.Provider>;
}
function useExample(){
  const example=useContext(ExampleContext);
  if(!example) throw new Error("TransferExample is required");
  return example;
}
export function Hero({children}:{children:ReactNode}){
  const {from,to,setFrom,setTo}=useExample();
  function swap(){ setFrom(to); setTo(from); }
  return <>
    <div className="hero__c">
      <h1 id="hero-h" aria-label="Switch AI chats. Keep your context.">
        Switch{" "}
        <button type="button" className="exchange" onClick={swap}
          aria-label={`Swap ${apps[from]} and ${apps[to]} in the demo`}
          title="Swap assistants in the demo">
          {[from,to].map(id=><span key={id}><Provider id={id}/></span>)}
          <Icon name="transfer"/>
        </button>{" "}chats.
        <span className="promise">Keep your context.</span>
      </h1>
      <div className="hero-actions">{children}</div>
    </div>
    <div className="hero__window">
      <Current/>
      <div role="group" className="app-frame" aria-label="ContextBridge transfer demo">
        <div className="windowbar"><i/><i/><i/><span>ContextBridge</span><Icon name="lock"/>Local storage</div>
        <div className="desk">
          <div className="railnav">
            <strong><img loading="lazy" width="25" height="25" src="/mark.svg" alt=""/>ContextBridge</strong>
            <span><Icon name="chat"/>Chats</span><span><Icon name="folder"/>Projects</span>
            <span><Icon name="memory"/>Memory</span><span className="chosen"><Icon name="transfer"/>Transfer</span>
          </div>
          <div className="workspace">
            <div className="demo-head"><strong>Switch AI</strong>
              <div className="platforms">{apps.map((app,id)=><button type="button" key={app} aria-label={"Transfer to "+app} title={app} aria-pressed={to===id} onClick={()=>{if(id===from)setFrom(to);setTo(id)}}><Provider id={id}/></button>)}</div>
            </div>
            <div className="route">
              <Picker id={from} label="Source AI" onPick={id=>{if(id===to)setTo(from);setFrom(id)}}/>
              <button type="button" onClick={swap} aria-label="Swap assistants"><Icon name="transfer"/></button>
              <Picker id={to} label="Destination AI" onPick={id=>{if(id===from)setFrom(to);setTo(id)}}/>
            </div>
            <div className="demo-line"><Icon name="folder"/>Theatre ordering app<span>Smart context</span></div>
            <div className="demo-line" aria-live="polite"><Icon name="check"/>Context preview for {apps[to]}</div>
            <p className="sample">Guests order snacks from their seats. Keep guest checkout and use PostgreSQL for orders.</p>
          </div>
        </div>
      </div>
    </div>
  </>;
}

const features = [
 ["Capture a conversation", "Open a supported chat. ContextBridge saves the messages it can see in your browser. Pause capture from the toolbar whenever you like.", "We’re building a theatre ordering app. Guests order snacks from their seats before the interval.", "Can we let people order snacks from their theatre seats before the break?"],
 ["Keep project memories", "Group related chats in Projects. Review suggested facts and preferences in Memory, then approve the ones you want to reuse.", "Use PostgreSQL for orders. Keep guest checkout available without an account.", "Let’s use PostgreSQL. Guests shouldn’t have to sign up."],
 ["Review the prompt", "Choose a destination and a compression mode. Edit the preview before inserting it, or copy it into the next chat yourself. You press Send.", "Continue with the checkout flow. How should we handle a sold-out item after a guest adds it to the basket?", "What if a snack sells out while it’s in the basket?"],
];
export function Guide(){
  const [index,set]=useState(0);
  const {from,to}=useExample();
  const parts=["Project","Approved memory","Next task"];
  return <div className="guide">
    <div className="steps">
      {features.map(([title,text,,message],i)=>
        <div key={title} className={index===i?"selected":""}>
          <button type="button" aria-pressed={index===i} aria-controls={`passage-${i}`} onClick={()=>set(i)}>
            <span>0{i+1}</span>{title}<Icon name="arrow"/>
          </button>
          <p>{text}</p>
          {index===i && <blockquote>
            <Provider id={from}/>
            <div><strong>Example message in {apps[from]}</strong><q>{message}</q></div>
          </blockquote>}
        </div>)}
    </div>
    <figure className="paper">
      <figcaption aria-label={`Example transfer from ${apps[from]} to ${apps[to]}`}>
        <Provider id={from}/>{apps[from]}<Icon name="arrow"/><Provider id={to}/>{apps[to]}
      </figcaption>
      <div className="prompt">
        <div><img loading="lazy" src="/mark.svg" alt="" width="26" height="26"/>Prompt for {apps[to]}</div>
        {features.map(([title,,part],i)=>
          <div key={title} id={`passage-${i}`} className={index===i?"excerpt":""}>
            <strong><Icon name={i===0?"chat":i===1?"memory":"check"}/>{parts[i]}</strong>
            <p>{part}</p>
          </div>)}
      </div>
      <span className="sr-example" aria-live="polite">{parts[index]}. {features[index][2]}</span>
    </figure>
  </div>;
}

export function Install({children}:{children:ReactNode}){
  const [brave,set]=useState(false);
  const address = (brave?"brave":"chrome")+"://extensions/";
  return <div className="setup">
    <div>
      <p>Install the ZIP manually in Chrome or Brave on desktop.</p>
      <div className="install-actions">
        <div className="browsers" role="group" aria-label="Browser">{["Chrome","Brave"].map((b,i)=><button key={b} aria-pressed={brave===!!i} onClick={()=>set(!!i)}>{b}</button>)}</div>
        {children}
      </div>
    <ol aria-live="polite">
      <li><strong>Extract the ZIP</strong><p>Keep the extracted folder somewhere permanent. Your browser loads ContextBridge from there.</p></li>
      <li><strong>Open {brave?"Brave":"Chrome"} extensions</strong><p>Type <code>{address}</code> in the address bar. Turn on Developer mode.</p></li>
      <li><strong>Choose Load unpacked</strong><p>Select the folder containing <code>manifest.json</code>. Pin ContextBridge in the Extensions menu.</p></li>
      <li><strong>Refresh your chat</strong><p>Open the toolbar icon to check capture. Choose Switch AI to prepare a transfer.</p></li>
    </ol>
    </div>
    <figure className="popup-preview">
      <img src="/extension-popup.png" width="368" height="587" loading="lazy"
        alt="ContextBridge popup with shortcuts for ChatGPT, Claude, Gemini and DeepSeek, plus Switch AI and Save Context."/>
      <figcaption>Open ContextBridge from the toolbar and choose an assistant to start a chat.</figcaption>
    </figure>
  </div>
}

const questions=[
 ["Which AI assistants can I use?", "You can move context between ChatGPT, Claude, Google Gemini and DeepSeek. If a site changes its layout and insertion fails, choose Copy Prompt and paste it into your chat."],
 ["Do I need an account or an API key?", "Local capture, memory and transfer work without a ContextBridge account or a paid API key. Each AI service still has its own sign-in rules and usage limits."],
 ["Where are my chats stored?", "By default, ContextBridge keeps chats in your browser profile. Inserting a prompt puts its text on the destination site. Check it for sensitive information first. Secret detection can miss things."],
 ["Can I transfer files and older messages?", "Only messages available on the page can be captured. A long chat may be incomplete. Check the preview and reattach any files the destination needs."],
 ["How do I control capture?", "Use Pause in the popup to stop capture in the current tab. Open Settings to change automatic capture, memory suggestions and approval preferences."],
 ["How do I update the extension?", "Extract the new ZIP into the same folder, replace the previous files and click Reload on the extensions page. Refresh your AI tabs. Removing the extension can erase local data."],
];
export function Questions(){
  return <div className="questions">{questions.map(([q,a],i)=>
    <details name="faq" key={q} open={i===0}><summary>{q}<Icon name="plus"/></summary>
      {i===0 && <div className="supported" aria-hidden="true">{apps.map((name,id)=><Provider id={id} key={name}/>)}</div>}
      <p>{a}</p></details>
  )}</div>
}
