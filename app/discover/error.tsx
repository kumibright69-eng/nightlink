"use client";

export default function DiscoverError({ reset }: { reset: () => void }) {
  return <main className="container-page narrow"><h1>Discover couldn’t load.</h1><p className="muted">Try again in a moment.</p><button className="btn" onClick={reset}>Try again</button></main>;
}
