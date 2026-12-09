export const metadata = { title: 'Empathy Arena', description: 'Empathy training for Orange Health Labs Control Tower agents' };
export default function RootLayout({ children }) {
  return (<html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" /><link rel="preconnect" href="https://fonts.googleapis.com" /><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;600;700;800&display=swap" /><link rel="stylesheet" href="/app.css" /><script dangerouslySetInnerHTML={{__html:"try{var t=localStorage.getItem('ea_theme');if(t)document.documentElement.setAttribute('data-theme',t)}catch(e){}"}} /></head><body>{children}</body></html>);
}
