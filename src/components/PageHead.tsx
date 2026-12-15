type Heading = { heading: string; subtitle: string; badge: string };

export function PageHead({ page }: { page: Heading }) {
  return (
    <header className="sh">
      <span className="badge" data-badge aria-hidden="true"><b>{page.badge}</b></span>
      <div>
        <h1 className="ph">{page.heading}</h1>
        <p className="sub" data-subtitle>{page.subtitle}</p>
      </div>
    </header>
  );
}
