import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import "./landing.css";

const industries = [
  { name: "Freight transport", title: "Every load deserves", accent: "the right journey.", text: "Connect your freight with available capacity. Find suitable transporters, agree on the details and follow every delivery.", image: "freight-cargo-routes", link: "Move your freight" },
  { name: "Passenger transport", title: "Bring people together.", accent: "We’ll connect the journey.", text: "From team transfers to group getaways, find buses and minibuses that fit your passengers and your plans.", image: "passenger-night", link: "Plan your journey" },
  { name: "Asset rental", title: "Big plans need", accent: "the right assets.", text: "Connect your next project with available machinery. Compare rental rates and manage delivery, handover and return.", image: "assets-night", link: "Find your next asset" },
];

const capabilities = [
  { name: "Matchmaking", caption: "Find the right fit", text: "Compare eligible trucks by pickup proximity, capacity, availability, preferred lanes and operator ratings. Review each recommendation before both parties agree.", stages: ["Requirements", "Eligibility", "Recommendation", "Agreement"], angle: 35 },
  { name: "Dispatch", caption: "Put your plan in motion", text: "Assign a driver to each confirmed vehicle, send the job offer and follow driver acceptance from the dispatch workspace.", stages: ["Confirmed", "Assign driver", "Driver accepts", "Ready to go"], angle: 0 },
  { name: "Live tracking", caption: "Stay close to every journey", text: "Follow shared driver GPS locations and trip milestones, from travel to pickup through to delivery. Keep the people involved informed as the journey progresses.", stages: ["To pickup", "Collected", "In transit", "Delivered"], angle: 65 },
  { name: "Compliance", caption: "Keep readiness in view", text: "Review vehicle and driver documents, monitor expiry dates and keep verification records together before assigning work.", stages: ["Upload", "Review", "Verify", "Monitor expiry"], angle: -35 },
];

export default function PublicLanding() {
  const [active, setActive] = useState(0);
  const [industry, setIndustry] = useState(0);
  const [capability, setCapability] = useState(0);
  const feature = capabilities[capability]!;
  const root = useRef<HTMLDivElement>(null);
  const touchStart = useRef<number | null>(null);
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduced.matches) return;
    const timer = window.setInterval(() => setActive(value => (value + 1) % industries.length), 6500);
    return () => window.clearInterval(timer);
  }, [active]);
  useEffect(() => {
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add("is-visible"); observer.unobserve(entry.target); }
    }), { threshold: 0.12 });
    root.current?.querySelectorAll(".lp-reveal").forEach(el => observer.observe(el));
    let frame = 0;
    const scroll = () => { if (!frame) frame = requestAnimationFrame(() => {
      root.current?.style.setProperty("--lp-scroll", `${Math.min(window.scrollY, 900) * 0.18}px`); frame = 0;
    }); };
    window.addEventListener("scroll", scroll, { passive: true });
    return () => { observer.disconnect(); window.removeEventListener("scroll", scroll); cancelAnimationFrame(frame); };
  }, []);
  return <div className="tamp-landing" ref={root}>
    <header className="lp-header"><Link className="lp-centred-brand" to="/" aria-label="TAMP home"><img src="/tamp-logo.png" alt="TAMP" /></Link><nav aria-label="Main navigation"><a href="#industries">Industries</a><a href="#matching">Matchmaking</a><a href="#operations">How it works</a></nav><div className="lp-account"><Link to="/login">Sign in</Link><Link className="lp-button" to="/register">Get started</Link></div></header>
    <main>
      <section className="lp-hero" aria-label="Explore TAMP industries" onTouchStart={e => { touchStart.current = e.touches[0]!.clientX; }} onTouchEnd={e => { if (touchStart.current !== null && Math.abs(e.changedTouches[0]!.clientX - touchStart.current) > 45) setActive(value => (value + (e.changedTouches[0]!.clientX < touchStart.current! ? 1 : 2)) % 3); touchStart.current = null; }}>
        <div className="lp-slides" style={{ transform: `translateX(-${active * 100}%)` }}>{industries.map((item, index) => <article className={`lp-slide ${active === index ? "is-active" : ""}`} key={item.name} aria-hidden={active !== index}>
          <img className="lp-hero-image" src={`/landing/${item.image}.webp`} alt="" fetchPriority={index === 0 ? "high" : "auto"} />
          <div className="lp-shade" /><div className="lp-hero-copy"><p className="lp-eyebrow">{item.name}</p><h1>{item.title}<br /><span>{item.accent}</span></h1><p>{item.text}</p><Link tabIndex={active === index ? 0 : -1} className="lp-button" to="/register">{item.link}</Link></div>
        </article>)}</div>
        <div className="lp-hero-bottom"><div className="lp-hero-caption"><strong>Move more. Run smarter.</strong><span>Freight · Passenger transport · Asset rental</span></div><div className="lp-slide-tabs" aria-label="Choose an industry">{industries.map((item, index) => <button key={item.name} onClick={() => setActive(index)} aria-pressed={index === active} className={index === active ? "selected" : ""}>{item.name}<span /></button>)}</div></div>
      </section>
      <section className="lp-showcase" id="industries">
        <div className="lp-showcase-heading lp-reveal"><p className="lp-eyebrow">A world of opportunity</p><h2>Whatever moves you.<br /><span>Make it happen.</span></h2></div>
        <div className="lp-showcase-layout">
          <div className="lp-industry-menu" aria-label="Explore industries">{industries.map((item, index) => <button key={item.name} aria-pressed={industry === index} onClick={() => setIndustry(index)} className={industry === index ? "chosen" : ""}><strong>{item.name}</strong><span>{index === 0 ? "Loads, lanes and available capacity" : index === 1 ? "Group travel, connected" : "Machinery for your next project"}</span></button>)}<p>One workspace for the people, vehicles and assets that keep your business moving.</p></div>
          <div className="lp-industry-stage">{industries.map((item, index) => <article className={industry === index ? "shown" : ""} key={item.name} aria-hidden={industry !== index}><img src={`/landing/${item.image}.webp`} alt={item.name} loading="lazy" /><div className="lp-stage-copy"><p className="lp-eyebrow">{item.name}</p><h3>{item.title} {item.accent}</h3><p>{item.text}</p><Link tabIndex={industry === index ? 0 : -1} to="/register" className="lp-button">{item.link}</Link></div></article>)}</div>
        </div>
      </section>
      <section className="lp-capabilities" id="matching">
        <div className="lp-capability-heading lp-reveal"><p className="lp-eyebrow">Built for the whole journey</p><h2>Your operations.<br /><span>In full view.</span></h2><p>Explore the tools that connect your next opportunity to the work on the ground.</p><Link className="lp-button" to="/register">Get started with TAMP</Link></div>
        <div className="lp-instrument-panel">
          <div className="lp-feature-select" aria-label="Explore platform features">{capabilities.map((item, index) => <button key={item.name} aria-pressed={capability === index} onClick={() => setCapability(index)} className={capability === index ? "active" : ""}>{item.name}</button>)}</div>
          <div className="lp-instrument-body">
            <div className="lp-dial" aria-hidden="true"><svg viewBox="0 0 320 215"><defs><linearGradient id="lp-dial-gold"><stop stopColor="#b47f00"/><stop offset="1" stopColor="#ffda50"/></linearGradient></defs><path className="lp-dial-track" d="M 40 175 A 120 120 0 1 1 280 175"/><path className="lp-dial-arc" d="M 40 175 A 120 120 0 1 1 280 175"/>{Array.from({ length: 25 }, (_, index) => <line key={index} x1="160" y1="43" x2="160" y2={index % 3 === 0 ? "57" : "50"} transform={`rotate(${-90 + index * 7.5} 160 175)`} />)}<g className="lp-dial-needle" style={{ transform: `rotate(${feature.angle}deg)` }}><path d="M 157 175 L 160 72 L 165 175 Z"/><circle cx="160" cy="175" r="9"/></g></svg><div className="lp-dial-caption">TAMP<span>CONNECTED OPERATIONS</span></div></div>
            <div className="lp-feature-description" key={feature.name}><p className="lp-eyebrow">{feature.name}</p><h3>{feature.caption}</h3><p>{feature.text}</p></div>
          </div>
          <div className="lp-feature-flow" aria-label={`${feature.name} process`}>{feature.stages.map(stage => <span key={stage}>{stage}</span>)}</div>
        </div>
      </section>
      <section className="lp-benefits lp-reveal"><h2>Less searching.<br />More moving.</h2><div><article><h3>Reduce empty miles</h3><p>Discover freight opportunities near available trucks and along preferred routes.</p></article><article><h3>Put capacity to work</h3><p>Source a single vehicle or coordinate multiple trucks across transporters.</p></article><article><h3>Keep everyone connected</h3><p>Bring offers, driver assignments, trip updates and documents into one workspace.</p></article></div></section>
      <section className="lp-process" id="operations"><p className="lp-eyebrow">From opportunity to operation</p><h2>A clear next step.<br />At every step.</h2><div className="lp-process-grid">{[["Tell us what you need", "Post freight, request a passenger quote or choose an asset and rental dates."], ["Connect and agree", "Review suitable capacity, compare details and confirm the terms with the provider."], ["Manage the journey", "Coordinate drivers, follow progress and keep waybills and handover records together."]].map(([title, text]) => <article className="lp-reveal" key={title}><h3>{title}</h3><p>{text}</p></article>)}</div></section>
      <section className="lp-cta lp-reveal"><p className="lp-eyebrow">Your next opportunity starts here</p><h2>Let’s move<br />forward. Together.</h2><Link className="lp-button" to="/register">Join TAMP</Link><Link to="/login">Already part of TAMP? Sign in</Link></section>
    </main><footer className="lp-footer"><img src="/tamp-logo.png" alt="TAMP" /><p>Freight. Passenger transport. Asset rental.</p><span>© {new Date().getFullYear()} TAMP</span></footer>
  </div>;
}
