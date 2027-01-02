import{c as f,r as y,a7 as I}from"./index-DL_uMlBW.js";/**
 * @license lucide-react v0.475.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const b=[["path",{d:"m12 19-7-7 7-7",key:"1l729n"}],["path",{d:"M19 12H5",key:"x3x0zl"}]],D=f("ArrowLeft",b);/**
 * @license lucide-react v0.475.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const x=[["path",{d:"m15 18-6-6 6-6",key:"1wnfg3"}]],k=f("ChevronLeft",x);/**
 * @license lucide-react v0.475.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const A=[["path",{d:"M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4",key:"1uf3rs"}],["polyline",{points:"16 17 21 12 16 7",key:"1gabdz"}],["line",{x1:"21",x2:"9",y1:"12",y2:"12",key:"1uyos4"}]],O=f("LogOut",A);/**
 * @license lucide-react v0.475.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const M=[["line",{x1:"4",x2:"20",y1:"12",y2:"12",key:"1e0a9i"}],["line",{x1:"4",x2:"20",y1:"6",y2:"6",key:"1owob3"}],["line",{x1:"4",x2:"20",y1:"18",y2:"18",key:"yk5zj1"}]],B=f("Menu",M);function L(t){const{baseUrl:n,accessToken:o,branchId:a,topics:c,onEvent:p}=t,[E,s]=y.useState(!1),w=y.useRef(p);return w.current=p,y.useEffect(()=>{if(!o||!a){s(!1);return}const l=(n||I()).trim();let d;l&&l.startsWith("http")?d=l.replace(/^http/,"ws").replace(/\/$/,"")+"/ws":d=`${window.location.protocol==="https:"?"wss:":"ws:"}//${window.location.host}/ws`;let S=!1,e=null,u;const N=()=>{try{e=new WebSocket(d)}catch{s(!1);return}e.onopen=()=>{e==null||e.send(`CONNECT
accept-version:1.2
host:localhost
Authorization:Bearer ${o}
X-Branch-Id:${a}

\0`)},e.onmessage=h=>{const $=(typeof h.data=="string"?h.data:"").split("\0").filter(r=>r.trim().length>0);for(const r of $)if(r.startsWith("CONNECTED"))s(!0),c.forEach((i,m)=>{e==null||e.send(`SUBSCRIBE
id:sub-${m}
destination:/topic/branches/${a}/${i}

\0`)});else if(r.startsWith("MESSAGE")){const i=r.indexOf(`

`);if(i!==-1){const m=r.slice(i+2).trim();try{const g=JSON.parse(m);w.current(g)}catch{}}}},e.onclose=()=>{s(!1),S||(u=window.setTimeout(N,4e3))},e.onerror=()=>{s(!1)}};return N(),()=>{S=!0,u&&window.clearTimeout(u),e&&e.readyState===WebSocket.OPEN&&e.send(`DISCONNECT

\0`),e==null||e.close()}},[o,n,a,c.join(",")]),{connected:E}}const R={BRANCHES_MANAGE:"branches.manage",KITCHEN_READ:"kitchen.read",KITCHEN_STATION_MANAGE_LIMITED:"kitchen.station.manage_limited"};function C(t,n){return!t||t.length===0?!1:t.includes(n)||t.includes("*")}function U(t,n){return!t||t.length===0?!1:n.some(o=>C(t,o))}function W(t,n="INR"){const a=(typeof t=="number"&&Number.isFinite(t)?t:0)/100;try{return new Intl.NumberFormat(n==="INR"?"en-IN":"en-US",{style:"currency",currency:n,minimumFractionDigits:2,maximumFractionDigits:2}).format(a)}catch{return`${n} ${a.toFixed(2)}`}}function v(t="cmd"){const n=typeof crypto<"u"&&crypto.randomUUID?crypto.randomUUID():`${Date.now()}-${Math.random().toString(36).slice(2,10)}`;return`${t}-${n}`}function F(t,n=Date.now()){const o=Math.max(0,Math.floor((n-new Date(t).getTime())/1e3)),a=Math.floor(o/60),c=o%60;return{seconds:o,label:`${String(a).padStart(2,"0")}:${String(c).padStart(2,"0")}`}}function H(t,n){const o=String(t??"").trim();if(!o||o==="NA")return"";const a=String(n??"").trim();return a?`${a} · ${o}`:o}export{D as A,k as C,O as L,B as M,R as P,H as a,F as b,v as c,W as f,U as h,L as u};
