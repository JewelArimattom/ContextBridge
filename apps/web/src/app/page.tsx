import { Demo, Guide, Install, Questions, Navigation } from "./product";
import extension from "../../../extension/package.json";

const { version } = extension;
const links = [["How it works","features"],["Installation","install"],["FAQ","faq"]];
function Brand({footer=false}:{footer?:boolean}){
  return <a className="nav__logo" href="#top"><img loading={footer?"lazy":"eager"} width="32" height="32" src="/mark.svg" alt=""/>ContextBridge</a>;
}
function Download({small=false}:{small?:boolean}) {
  return <a className="btn btn--primary" download={"ContextBridge-"+version+".zip"} href="/contextbridge.zip">
    {small ? "Download" : "Download extension"}
  </a>;
}

export default function HomePage(){
  return <>
    <header className="nav nav--cards"><div className="wrap nav__bar">
      <a className="skip-link" href="#top">Skip to content</a>
      <Brand/>
      <Navigation links={links}/>
      <div className="nav__actions"><Download small/></div>
      <button className="nav__toggle" type="button" aria-expanded="false" aria-label="Menu">
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M2 6h16M2 14h16" stroke="currentColor" strokeWidth="1.6"/></svg>
      </button>
    </div></header>
    <main id="top">
      <section className="hero hero--centred" data-enter="" aria-labelledby="hero-h">
        <div className="wrap"><div className="hero-text">
          <div className="hero__c">
            <span className="pill"><span>v{version}</span><span>For Chrome and Brave</span></span>
            <h1 id="hero-h">Switch AI chats without starting over.</h1>
            <p className="hero__lead">Carry your project between ChatGPT, Claude, Gemini and DeepSeek. Review each transfer in your browser.</p>
            <div className="btn-row"><Download/><a className="btn btn--secondary" href="#features">See how it works</a></div>
          </div>
          <div className="hero__window" data-ui-pause-host="" data-fx="fluted-glass" data-fx-seed="532" data-visual="">
            <Demo/>
          </div>
        </div></div>
      </section>
      <section className="section" id="features">
        <div className="wrap">
          <div className="section-head"><h2>What goes into the next chat?</h2></div>
          <Guide/>
        </div>
      </section>
      <section className="section ground-inverse" id="install" data-moment="iris-opens" data-moment-opts='{"from":"base"}'>
        <div className="wrap">
          <div className="section-head"><h2>Install the browser extension.</h2></div>
          <Install><Download/></Install>
        </div>
      </section>
    </main>
    <footer className="footer closing" id="faq"><div className="wrap">
      <div className="closing__cta help">
        <h2>Frequently asked questions</h2>
        <Questions/>
      </div>
      <div className="closing__links end">
        <div className="foot-main">
          <div className="foot-brand">
            <Brand footer/>
            <p>Keep your project context across AI chats.</p>
          </div>
          <nav aria-label="Footer">
            <a href="#features">How it works</a>
            <a href="#install">Installation guide</a>
          </nav>
          <div className="foot-download">
            <Download/>
            <span>v{version} · ZIP for Chrome and Brave</span>
          </div>
        </div>
        <div className="foot-base">
          <span>© {new Date().getFullYear()} ContextBridge</span>
          <a href="#top">Back to top
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M12 21V3m-7 7 7-7 7 7"/>
            </svg>
          </a>
        </div>
      </div>
    </div></footer>
  </>;
}

