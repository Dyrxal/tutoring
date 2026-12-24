const tileCounts = {cards: 4, metrics: 3, rows: 3, question: 1, paper: 1, compact: 1, calendar: 1};
type Layout = keyof typeof tileCounts;

export default function SkeletonScreen({label, layout = "rows", heading = false}: {
  label: string;
  layout?: Layout;
  heading?: boolean;
}) {
  return <div className="skeleton-screen" data-layout={layout} role="status">
    <p className="skeleton-screen-label">{label}</p>
    <div className="skeleton-screen-shapes" aria-hidden="true">
      {heading && <div className="skeleton-screen-heading"><span/><span/></div>}
      <div className="skeleton-screen-grid">
        {Array.from({length: tileCounts[layout]}, (_, index) => (
          <div className="skeleton-screen-tile" key={index}><span/><span/></div>
        ))}
      </div>
    </div>
  </div>;
}
