interface Props {
  comms: string[];
  postmortem: string;
}

export function CommsFeed({ comms, postmortem }: Props) {
  return (
    <section className="panel area-comms" aria-label="Comms and Postmortem">
      <h2 className="panel-title">
        <span>Comms & Postmortem</span>
        <span className="badge">{comms.length}</span>
      </h2>
      <div className="scroll-feed">
        {comms.length === 0 ? (
          <p className="card">No operator updates published yet.</p>
        ) : (
          comms.map((msg, idx) => (
            <article key={idx} className="card">
              <p style={{ margin: 0, fontSize: "0.88rem" }}>{msg}</p>
            </article>
          ))
        )}
        {postmortem && (
          <details open>
            <summary style={{ cursor: "pointer", fontWeight: 600, marginBlock: "0.4rem" }}>
              Draft Postmortem
            </summary>
            <pre className="postmortem-pre">{postmortem}</pre>
          </details>
        )}
      </div>
    </section>
  );
}
