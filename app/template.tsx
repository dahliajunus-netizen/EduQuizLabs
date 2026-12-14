// A template remounts on every navigation, so each page gets a short fade-in.
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="edu-page-enter">{children}</div>;
}
