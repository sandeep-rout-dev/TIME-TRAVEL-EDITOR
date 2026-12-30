/** Lets the page draw, and hear the user, between two pieces of work. */
export const rest = () => new Promise<void>((ok) => setTimeout(ok, 0))
