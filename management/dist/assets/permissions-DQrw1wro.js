import{c as y,r as m,a4 as g}from"./index-M0pYRv7J.js";/**
 * @license lucide-react v0.475.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const I=[["path",{d:"m15 18-6-6 6-6",key:"1wnfg3"}]],_=y("ChevronLeft",I);/**
 * @license lucide-react v0.475.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const x=[["path",{d:"M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4",key:"1uf3rs"}],["polyline",{points:"16 17 21 12 16 7",key:"1gabdz"}],["line",{x1:"21",x2:"9",y1:"12",y2:"12",key:"1uyos4"}]],D=y("LogOut",x);/**
 * @license lucide-react v0.475.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const C=[["line",{x1:"4",x2:"20",y1:"12",y2:"12",key:"1e0a9i"}],["line",{x1:"4",x2:"20",y1:"6",y2:"6",key:"1owob3"}],["line",{x1:"4",x2:"20",y1:"18",y2:"18",key:"yk5zj1"}]],O=y("Menu",C);function B(t){const{baseUrl:n,accessToken:o,branchId:a,topics:r,onEvent:p}=t,[E,c]=m.useState(!1),S=m.useRef(p);return S.current=p,m.useEffect(()=>{if(!o||!a){c(!1);return}const f=(n||g()).trim();let l;f&&f.startsWith("http")?l=f.replace(/^http/,"ws").replace(/\/$/,"")+"/ws":l=`${window.location.protocol==="https:"?"wss:":"ws:"}//${window.location.host}/ws`;let w=!1,e=null,d;const N=()=>{try{e=new WebSocket(l)}catch{c(!1);return}e.onopen=()=>{e==null||e.send(`CONNECT
accept-version:1.2
host:localhost
Authorization:Bearer ${o}
X-Branch-Id:${a}

\0`)},e.onmessage=u=>{const b=(typeof u.data=="string"?u.data:"").split("\0").filter(s=>s.trim().length>0);for(const s of b)if(s.startsWith("CONNECTED"))c(!0),r.forEach((i,h)=>{e==null||e.send(`SUBSCRIBE
id:sub-${h}
destination:/topic/branches/${a}/${i}

\0`)});else if(s.startsWith("MESSAGE")){const i=s.indexOf(`

`);if(i!==-1){const h=s.slice(i+2).trim();try{const $=JSON.parse(h);S.current($)}catch{}}}},e.onclose=()=>{c(!1),w||(d=window.setTimeout(N,4e3))},e.onerror=()=>{c(!1)}};return N(),()=>{w=!0,d&&window.clearTimeout(d),e&&e.readyState===WebSocket.OPEN&&e.send(`DISCONNECT

\0`),e==null||e.close()}},[o,n,a,r.join(",")]),{connected:E}}const R={BRANCHES_MANAGE:"branches.manage",KITCHEN_READ:"kitchen.read",KITCHEN_STATION_MANAGE_LIMITED:"kitchen.station.manage_limited"};function M(t,n){return!t||t.length===0?!1:t.includes(n)||t.includes("*")}function U(t,n){return!t||t.length===0?!1:n.some(o=>M(t,o))}function k(t,n="INR"){const a=(typeof t=="number"&&Number.isFinite(t)?t:0)/100;try{return new Intl.NumberFormat(n==="INR"?"en-IN":"en-US",{style:"currency",currency:n,minimumFractionDigits:2,maximumFractionDigits:2}).format(a)}catch{return`${n} ${a.toFixed(2)}`}}function L(t="cmd"){const n=typeof crypto<"u"&&crypto.randomUUID?crypto.randomUUID():`${Date.now()}-${Math.random().toString(36).slice(2,10)}`;return`${t}-${n}`}function W(t,n=Date.now()){const o=Math.max(0,Math.floor((n-new Date(t).getTime())/1e3)),a=Math.floor(o/60),r=o%60;return{seconds:o,label:`${String(a).padStart(2,"0")}:${String(r).padStart(2,"0")}`}}function v(t,n){const o=String(t??"").trim();if(!o||o==="NA")return"";const a=/^table\b/i.test(o)?o:`Table ${o}`,r=String(n??"").trim();return r?`${r} · ${a}`:a}export{_ as C,D as L,O as M,R as P,v as a,W as b,L as c,k as f,U as h,B as u};
