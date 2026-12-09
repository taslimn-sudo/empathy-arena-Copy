import Script from 'next/script';
export default function Page() {
  return (<><div className="wrap" id="app" /><div id="toast" /><Script src="/xlsx.full.min.js" strategy="beforeInteractive" /><Script src="/mammoth.browser.min.js" strategy="beforeInteractive" /><Script src="/app.js" strategy="afterInteractive" /></>);
}
