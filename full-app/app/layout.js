export const metadata = { title: 'Empathy Arena', description: 'Empathy training for Orange Health Labs Control Tower agents' };
export default function RootLayout({ children }) {
  return (<html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" /><link rel="stylesheet" href="/app.css" /></head><body>{children}</body></html>);
}
