import { Frame } from './Frame.tsx'

const Stub = ({ title }: { title: string }) => <Frame><main id="main"><h1>{title}</h1><p>{'This page is being written. '.repeat(6)}</p></main></Frame>
export const Architecture = () => <Stub title="Architecture" />
export const Algorithms = () => <Stub title="Algorithms" />
export const Benchmarks = () => <Stub title="Benchmarks" />
