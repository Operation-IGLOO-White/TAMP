import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import "./landing.css";

const industries = [
  { name: "Freight transport", title: "Every load deserves", accent: "the right journey.", text: "Connect your freight with available capacity. Find suitable transporters, agree on the details and follow every delivery.", image: "freight-cargo-routes", link: "Move your freight" },
  { name: "Passenger transport", title: "Bring people together.", accent: "We’ll connect the journey.", text: "From team transfers to group getaways, find buses and minibuses that fit your passengers and your plans.", image: "passenger-night", link: "Plan your journey" },
  { name: "Asset rental", title: "Big plans need", accent: "the right assets.", text: "Connect your next project with available machinery. Compare rental rates and manage delivery, handover and return.", image: "assets-night", link: "Find your next asset" },
];

export default function PublicLanding() {
  const [active, setActive] = useState(0);
  const [industry, setIndustry] = useState(0);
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
      <section className="lp-engine" id="matching"><div className="lp-engine-heading lp-reveal"><p className="lp-eyebrow">Freight matchmaking</p><h2>The right fit.<br /><span>For the road ahead.</span></h2><p>Discover suitable trucks through clear, explainable recommendations. You review the details. Both parties agree.</p><Link className="lp-button" to="/register">Find your match</Link></div>
        <div className="lp-engine-visual lp-reveal"><div className="lp-engine-request"><span>Your freight requirement</span><strong>A load ready to move.</strong><p>Pickup location · Cargo · Capacity · Timing</p></div><div className="lp-engine-lines"><span /><span /><span /></div><div className="lp-engine-core">TAMP<span>Compare. Recommend. Connect.</span></div><div className="lp-engine-factors">{["Pickup proximity", "Capacity fit", "Availability", "Preferred lanes", "Operator ratings"].map(label => <span key={label}>{label}</span>)}</div><div className="lp-engine-result"><img src="/landing/freight-cargo-routes.webp" alt="Freight vehicle available for matching" loading="lazy" /><div><span>From recommendation to agreement</span><strong>Review your next opportunity.</strong><p>Vehicle details, route and terms. Together.</p></div></div></div>
      </section>
      <section className="lp-benefits lp-reveal"><h2>Less searching.<br />More moving.</h2><div><article><h3>Reduce empty miles</h3><p>Discover freight opportunities near available trucks and along preferred routes.</p></article><article><h3>Put capacity to work</h3><p>Source a single vehicle or coordinate multiple trucks across transporters.</p></article><article><h3>Keep everyone connected</h3><p>Bring offers, driver assignments, trip updates and documents into one workspace.</p></article></div></section>
      <section className="lp-process" id="operations"><p className="lp-eyebrow">From opportunity to operation</p><h2>A clear next step.<br />At every step.</h2><div className="lp-process-grid">{[["Tell us what you need", "Post freight, request a passenger quote or choose an asset and rental dates."], ["Connect and agree", "Review suitable capacity, compare details and confirm the terms with the provider."], ["Manage the journey", "Coordinate drivers, follow progress and keep waybills and handover records together."]].map(([title, text]) => <article className="lp-reveal" key={title}><h3>{title}</h3><p>{text}</p></article>)}</div></section>
      <section className="lp-cta lp-reveal"><p className="lp-eyebrow">Your next opportunity starts here</p><h2>Let’s move<br />forward. Together.</h2><Link className="lp-button" to="/register">Join TAMP</Link><Link to="/login">Already part of TAMP? Sign in</Link></section>
    </main><footer className="lp-footer"><img src="/tamp-logo.png" alt="TAMP" /><p>Freight. Passenger transport. Asset rental.</p><span>© {new Date().getFullYear()} TAMP</span></footer>
  </div>;
}
