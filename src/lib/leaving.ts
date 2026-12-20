/**
 * A tap on a link while a page is still starting drops the scripts that page
 * is fetching: Safari and Firefox stop them as soon as the next page is asked
 * for, Chrome keeps them. The loader asks for a dropped script once more and
 * then reports a failed load. Safari drops the second one too, so a page with
 * nothing wrong with it said "This page didn't load" until the next one came.
 *
 * So while the page is being left, a dropped script is not a failure: it is
 * asked for again each second, out of sight. The next page usually comes
 * first. If it never does (the member stopped it, or the link was a
 * download), the script arrives and this page comes alive. After
 * LEAVING_FOR_MS the loader is told, and the failure shows as it always did.
 *
 * Only our own scripts, and only after a tap on a link, a form sent, or the
 * browser's own word that the page is being left. Taps and forms are noted
 * here because not every browser gives that word. Whether the page's script
 * answered a tap itself is read when a script is dropped, not at the tap,
 * when it is not yet known.
 *
 * Listening for `beforeunload` does not stop a browser keeping the page whole
 * for Back: measured with and without it in all three engines (PR 430).
 *
 * The script is asked for by its address exactly as the loader wrote it: that
 * is how the loader knows it when it arrives.
 *
 * It runs in the root layout, before anything it could be too late for.
 */
export const LEAVING_FOR_MS = 30_000;
const AGAIN_MS = 1_000;

export const LEAVING_SCRIPT = `(function(){
var gone=[],first=new WeakMap();
function recent(e){return performance.now()-e.timeStamp<${LEAVING_FOR_MS}}
function note(e){if(e.type!=="click"||(e.target.closest&&e.target.closest("a[href]")))gone=gone.filter(recent).concat(e)}
["click","submit","beforeunload"].forEach(function(t){addEventListener(t,note,true)});
addEventListener("error",function(e){
var s=e.target;
if(!s||s.tagName!=="SCRIPT"||s.src.indexOf(location.origin+"/_next/static/")!==0)return;
var asked=first.get(s)||s;
if(!gone.some(function(g){return recent(g)&&!g.defaultPrevented})){if(asked!==s)asked.dispatchEvent(new Event("error"));return}
e.stopImmediatePropagation();
setTimeout(function(){var n=document.createElement("script");n.setAttribute("src",s.getAttribute("src"));first.set(n,asked);s.remove();document.head.appendChild(n)},${AGAIN_MS});
},true);
})();`;
