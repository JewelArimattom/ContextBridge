import { Current } from "./current";
import { PageMotion } from "./page-motion";
import { TransferExample, Hero, Guide, Install, Questions, Navigation } from "./product";
import extension from "../../../extension/package.json";

const { version } = extension;
const links = [["How it works","features"],["Installation","install"],["FAQ","faq"]];
function Brand(){
  return <a className="nav__logo" href="#top"><img width="32" height="32" src="/mark.svg" alt=""/>ContextBridge</a>;
}
function Download({label="Download extension ZIP"}:{label?:string}) {
  return <a className="btn btn--primary" download={"ContextBridge-"+version+".zip"} href="/contextbridge.zip">
    {label}
  </a>;
}

export default function HomePage(){
  return <>
    <header className="nav nav--cards"><div className="wrap nav__bar">
      <a className="skip-link" href="#top">Skip to content</a>
      <Brand/>
      <Navigation links={links}/>
      <div className="nav__actions"><Download label="Download"/></div>
      <button className="nav__toggle" type="button" aria-expanded="false" aria-label="Menu">
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M2 6h16M2 14h16" stroke="currentColor" strokeWidth="1.6"/></svg>
      </button>
    </div></header>
    <PageMotion/>
    <main id="top">
      <TransferExample>
        <section className="hero hero--centred" data-enter="" aria-labelledby="hero-h">
          <div className="wrap"><div className="hero-text">
            <Hero>
              <p className="hero__lead">Move your project between ChatGPT, Claude, Gemini and DeepSeek. Choose what the next chat remembers.</p>
              <p className="compatibility">Extension for desktop Chrome and Brave</p>
              <div className="btn-row">
                <Download label="Download ZIP"/>
                <a className="btn btn--secondary" href="#install">Install guide</a>
              </div>
            </Hero>
          </div></div>
        </section>
        <section id="features" aria-labelledby="guide-title">
          <div className="wrap">
            <h2 id="guide-title">What goes into <span>the next chat?</span></h2>
            <Guide/>
          </div>
        </section>
      </TransferExample>
      <section className="section ground-inverse" id="install" data-moment="iris-opens" data-moment-opts='{"from":"base"}'>
        <div className="wrap">
          <div className="section-head"><h2>Install the browser extension.</h2></div>
          <Install><Download/></Install>
        </div>
      </section>
      <section id="faq" aria-labelledby="faq-title">
        <div className="wrap help">
          <h2 id="faq-title">Frequently<br/>asked <span>questions.</span></h2>
          <Questions/>
        </div>
      </section>
    </main>
    <footer className="end">
      <Current footer/>
      <div className="wrap">
        <div className="foot-main">
          <h2>Pick up where<br/>you left off.</h2>
          <div className="foot-download">
            <span>v{version} · Desktop Chrome and Brave</span>
            <Download/>
            <a className="foot-guide" href="#install">Installation guide</a>
          </div>
        </div>
        <a className="signature" href="#top" aria-label="ContextBridge home">
          <svg viewBox="0 0 64 64" aria-hidden="true" fill="none" strokeWidth="8" strokeLinecap="round">
            <g transform="rotate(-35 32 32)">
              <path stroke="currentColor" d="M28 20H17a12 12 0 0 0 0 24h11"/>
              <path stroke="#9dffdd" d="M36 20h11a12 12 0 0 1 0 24H36"/>
              <path stroke="currentColor" d="M22 32h20"/>
            </g>
          </svg>
          ContextBridge
        </a>
        <div className="foot-base">
          <span>© {new Date().getFullYear()} ContextBridge</span>
          <nav aria-label="Footer">
            {links.filter(([,id])=>id!=="install").map(([label,id])=><a key={id} href={"#"+id}>{label}</a>)}
          </nav>
          <a href="#top">Back to top
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M12 21V3m-7 7 7-7 7 7"/>
            </svg>
          </a>
        </div>
      </div>
    </footer>
  </>;
}

