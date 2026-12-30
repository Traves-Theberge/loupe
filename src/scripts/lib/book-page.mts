// Loupe — the booklet itself: a cover, the contents, one page of the app at a time to mark and
// design in, and the marks in its margin. Everything from the project is put in as text; the
// pages are sandboxed frames that talk with it by message (lib/book-inside.mjs).
import { CSS, REFRESH, WHOLE, brandBar, given } from '../report.mjs'
import { ICON } from './look.mjs'

export interface BookPageOptions {
  nav?: string
  sidecar?: boolean
  data?: unknown
}

const STYLE = `
:root{--pen:#c93a22;--pen-fg:#fff;--pen-soft:#c93a2214;--ring1:#ffb45c;--ring2:#ff6a4d;--ring3:#f59ac0;--ring4:#a9b8f5;--ring5:#ffe2a8;--desk:#ecebe6}
@media (prefers-color-scheme:dark){:root{--pen:#ff8d74;--pen-fg:#2a0d06;--pen-soft:#ff8d7422;--desk:#141514;--ring5:#8a5a24}}
html,body{height:100%}body{overflow:hidden}[hidden]{display:none!important}
.book{height:100vh;height:100dvh;display:grid;grid-template-rows:auto minmax(0,1fr);background:var(--bg)}
.book .brand #cover{font-size:14px;color:var(--fg2);padding:4px 9px;margin-left:-6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.book .brand #cover:hover{background:var(--hover);color:var(--fg)}
/* is the booklet true to the app: said in the corner */
.live{display:flex;align-items:center;gap:8px;min-width:0;padding:6px 13px;border-radius:var(--r2);background:var(--sunk);color:var(--fg2);line-height:20px}.live span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.live[hidden]{display:none}.live i{width:7px;height:7px;border-radius:50%;corner-shape:round;background:var(--pen);flex:none;box-shadow:0 0 0 3px var(--pen-soft)}
.book button,.book select,.book input,.book textarea{font:inherit;font-size:13.5px;color:var(--fg);background:none;border:0;border-radius:var(--r2)}
.book button{cursor:pointer}.book button:disabled{color:var(--faint);cursor:default}
.book .main{background:var(--cta);color:var(--cta-fg)!important;font-weight:600;padding:9px 18px;border-radius:var(--r3)!important}.book .main:hover{filter:brightness(1.08)}.book .main:disabled{background:var(--sunk);color:var(--mute)!important;filter:none}
.book .main.pen{background:var(--pen)!important;color:var(--pen-fg)!important}
/* the cover */
.cover{min-height:0;display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,400px)}
.cover .face{position:relative;margin:0 0 10px 10px;border-radius:var(--r4);background:var(--surface);box-shadow:0 0 0 1px var(--line),0 1px 3px #0000000a;display:flex;flex-direction:column;justify-content:center;padding:0 clamp(24px,6vw,96px);overflow:hidden;isolation:isolate}
.lens{position:absolute;z-index:-1;width:min(112vh,78vw);aspect-ratio:1;left:50%;top:50%;transform:translate(-50%,-50%);border-radius:50%;corner-shape:round;filter:blur(26px);background:conic-gradient(from 210deg,var(--ring1),var(--ring2),var(--ring3),var(--ring4),var(--ring5),var(--ring1));-webkit-mask:radial-gradient(closest-side,#0000 69%,#000 76%,#000c 84%,#0000 100%);mask:radial-gradient(closest-side,#0000 69%,#000 76%,#000c 84%,#0000 100%)}
.lens.edge{filter:none;opacity:.55;-webkit-mask:radial-gradient(closest-side,#0000 71.6%,#000 71.9%,#0000 74%);mask:radial-gradient(closest-side,#0000 71.6%,#000 71.9%,#0000 74%)}
@media (prefers-color-scheme:dark){.lens{opacity:.72}.lens.edge{opacity:.9}}
@media (prefers-reduced-motion:no-preference){.lens{animation:turn 90s linear infinite}@keyframes turn{to{transform:translate(-50%,-50%) rotate(1turn)}}}
.cover h1{font-size:clamp(52px,8.6vw,132px);line-height:.94;letter-spacing:-.045em;text-align:center;margin:0 auto;overflow-wrap:anywhere;max-width:9em}
.cover .sub{text-align:center;color:var(--fg2);font-size:17px;margin:22px auto 26px;max-width:34em;text-wrap:balance}
.cover .go{display:flex;justify-content:center}.cover .go .main{font-size:15px;padding:12px 26px}
.cover .contents{overflow:auto;padding:18px 22px 60px 34px}
.contents h2{font-size:15px;font-family:var(--sans);font-weight:600;letter-spacing:0;margin:26px 0 4px;color:var(--mute)}.contents h2:first-child{margin-top:0}
.contents button{display:flex;align-items:baseline;gap:10px;width:100%;text-align:left;padding:6px 8px;margin:0 -8px;border-radius:var(--r2)}
.contents .t{font:400 21px/1.25 var(--serif);letter-spacing:-.012em;min-width:0;overflow-wrap:anywhere}.contents .many{margin-left:auto;flex:none;font-size:12.5px;color:var(--mute)}
.contents button:hover{background:var(--hover)}
.d{width:7px;height:7px;border-radius:50%;corner-shape:round;flex:none;align-self:center;background:var(--pen)}.d.changed,.d.found{background:none;box-shadow:inset 0 0 0 1.5px var(--ok)}.d.found{box-shadow:inset 0 0 0 1.5px var(--pen)}.d.way{background:var(--ok)}
/* a page on the desk */
.open{display:grid;grid-template-columns:264px minmax(0,1fr) 336px;min-height:0}
.rail-left{display:flex;flex-direction:column;min-height:0;min-width:0}
.find{position:relative;padding:2px 14px 10px}.find input{width:100%;height:40px;padding:0 14px 0 38px;background:var(--sunk);border-radius:var(--r3)}.find input::placeholder{color:var(--mute)}.find input:focus{outline:2px solid var(--accent);outline-offset:-1px;background:var(--surface)}.find svg{position:absolute;left:28px;top:14px;width:16px;height:16px;fill:none;stroke:var(--mute);stroke-width:2;stroke-linecap:round;pointer-events:none}
.rail-left .contents{flex:1;min-height:0;overflow:auto;padding:4px 8px 40px 14px;-webkit-mask:linear-gradient(#0000,#000 12px calc(100% - 36px),#0000);mask:linear-gradient(#0000,#000 12px calc(100% - 36px),#0000)}.rail-left .contents>p{color:var(--mute);font-size:13.5px;margin:8px 12px}.rail-left .contents .t{font:500 14px/1.35 var(--sans);letter-spacing:0}.rail-left .contents h2{font-size:12.5px;margin:22px 12px 6px}.rail-left .contents h2:first-child{margin-top:8px}
#close-pages{display:none;position:absolute;right:20px;top:7px;width:32px;height:32px;padding:0;place-items:center;border-radius:var(--r2);background:var(--surface)}#close-pages .tool-icon{display:block}
#close-marks{display:none;position:absolute;z-index:1;right:12px;top:10px;width:34px;height:34px;padding:0;place-items:center;border-radius:var(--r2);background:var(--sunk)}#close-marks .tool-icon{display:block}
.rail-left .contents button{margin:0 0 1px;padding:7px 12px;border-radius:var(--r2);color:var(--fg2);transition:background-color .12s,color .12s}.rail-left .contents button:hover{color:var(--fg)}
.rail-left .contents .has{align-items:center;gap:12px;padding:6px 10px 6px 6px}.rail-left .contents .shot{width:72px;height:45px;flex:none;object-fit:cover;object-position:top;border-radius:var(--r1);background:var(--sunk);box-shadow:0 0 0 1px var(--line2)}.rail-left .here .has .shot{width:56px;height:35px}
.rail-left .contents .many{font-size:12px}.rail-left .contents small{display:block;font-size:12.5px;font-weight:400;color:var(--mute)}.rail-left .contents .hit[aria-current=true]{background:var(--surface);box-shadow:0 0 0 1px var(--line)}
/* the screen one looks at: a card with its states, and what opens from the one shown */
.here{margin:3px 0 7px;padding:5px;border-radius:var(--r3);background:var(--surface);box-shadow:0 0 0 1px var(--line),0 2px 8px -3px #0000001f}
.rail-left .here button{padding:6px 9px;border-radius:calc(var(--r3) - 5px)}.rail-left .here .screen{color:var(--fg)}.rail-left .here .screen .t{font:400 19px/1.25 var(--serif);letter-spacing:-.012em}
.rail-left .here .state .t{font-size:13.5px;font-weight:400;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}.rail-left .here .state.in .t{color:var(--fg);font-weight:500}.rail-left .here .state[aria-current=true]{background:var(--sunk);color:var(--fg)}.rail-left .here .state[aria-current=true] .t{font-weight:600}
.here h3{font:600 12px/1.3 var(--sans);letter-spacing:0;color:var(--mute);margin:10px 9px 4px}
.desk{display:flex;flex-direction:column;min-width:0;min-height:0;position:relative;margin:0 0 10px;border-radius:var(--r4);background:var(--desk);overflow:hidden;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--fg) 7%,transparent),inset 0 2px 5px #0000000a;container:desk / inline-size}
.titles{display:flex;align-items:baseline;gap:16px;padding:20px 28px 14px;overflow:hidden;white-space:nowrap;-webkit-mask:linear-gradient(90deg,#000 70%,#0000);mask:linear-gradient(90deg,#000 70%,#0000);flex:none}
.titles button,.titles span{font:italic 400 25px/1.2 var(--serif);letter-spacing:-.02em;color:var(--mute);padding:2px 0;border-radius:var(--r0);flex:none}.titles button:hover{color:var(--fg);text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:5px}
.titles h1{font-size:33px;line-height:1.15;letter-spacing:-.028em;flex:none;max-width:none}
#view{flex:1;min-height:0;position:relative;margin:0 28px;overflow:auto;overscroll-behavior:contain}
.sheet{position:absolute;overflow:hidden;border-radius:var(--r3);box-shadow:0 0 0 1px #0000001a,0 24px 60px -30px #0000006b,0 2px 6px #00000014}
.sheet iframe{position:absolute;inset:0;border:0;transform-origin:0 0;background:#fff}.sheet:not(.up){opacity:0}
/* the arrows keep their size and their distance from the tools at every window, page and size */
.rail{flex:none;display:flex;justify-content:center;align-items:center;gap:10px;padding:14px 12px 16px}
.rail>.turn{width:48px;height:48px;padding:0!important;display:grid;place-items:center;background:var(--surface);border-radius:var(--r3);box-shadow:0 0 0 1px var(--line2),0 12px 30px -16px #0006}.rail>.turn svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.rail>div{display:flex;align-items:center;gap:2px;background:var(--surface);border-radius:var(--r3);padding:5px;box-shadow:0 0 0 1px var(--line2),0 12px 30px -16px #0006;min-width:0;max-width:100%;overflow-x:auto;scrollbar-width:none}
.rail button,.rail select{min-height:38px;padding:0 14px;border-radius:calc(var(--r3) - 5px);white-space:nowrap;font-weight:500;flex:none}.rail button:hover:not(:disabled),.rail select:hover{background:var(--hover)}
.rail button[aria-pressed=true]{background:var(--fg);color:var(--bg)}.rail button[aria-pressed=true]:hover{background:var(--fg)}
.rail #size{width:106px}.rail #theme{width:64px;padding:0;text-align:center}
.rail .zoom-value{min-width:42px;text-align:center;font-size:12.5px;font-variant-numeric:tabular-nums;color:var(--fg2)}.rail .zoom-control{width:36px;padding:0!important;font-size:17px}
.tool-icon{display:none;width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}.zoom-control .tool-icon{display:block;margin:auto}.tool-button{display:flex;align-items:center;justify-content:center;gap:9px}
#more{display:none}#more-tools{position:absolute;z-index:5;right:66px;bottom:82px;width:min(232px,calc(100% - 24px));padding:8px;background:var(--surface);border-radius:var(--r3);box-shadow:0 0 0 1px var(--line2),0 18px 44px -18px #0009;opacity:0;visibility:hidden;pointer-events:none;transform:translateY(8px) scale(.98);transform-origin:bottom right;transition:opacity .16s ease,transform .16s ease,visibility .16s}
#more-tools.open{opacity:1;visibility:visible;pointer-events:auto;transform:translateY(0) scale(1)}#more-tools{max-height:calc(100% - 110px);overflow:auto}#more-tools button{width:100%;min-height:40px;padding:7px 10px;display:flex;align-items:center;gap:11px;text-align:left;border-radius:var(--r2)}#more-tools button:hover:not(:disabled){background:var(--hover)}#more-tools .tool-icon{display:block}#more-tools button:disabled{color:var(--faint)}#more-tools button[aria-pressed=true]{background:var(--sunk);color:var(--fg)}#more-tools label{display:flex;align-items:center;gap:10px;padding:7px 10px;color:var(--mute);font-size:13px}#more-tools select{flex:1;min-width:0;background:var(--bg);border:1px solid var(--line2);padding:6px 8px}#more-tools hr{height:1px;border:0;background:var(--line2);margin:5px 8px}.more-zoom{display:flex;align-items:center;gap:4px;padding:5px 7px}.more-zoom button{width:40px;min-width:40px;padding:0!important;justify-content:center}.more-zoom output{flex:1;text-align:center;font-size:13px;font-variant-numeric:tabular-nums;color:var(--fg2)}
#more-tools .popover-title{position:sticky;top:-8px;z-index:1;display:flex;align-items:center;gap:8px;margin:-8px -8px 4px;padding:8px 8px 7px 14px;background:var(--surface);color:var(--fg);font-size:13px;font-weight:600}#more-tools .popover-title span{flex:1}#more-tools .popover-title button{width:32px;min-width:32px;min-height:32px;padding:0;justify-content:center;color:var(--mute)}#more-tools .popover-title button:hover{color:var(--fg)}
.rail hr{width:1px;height:20px;border:0;background:var(--line2);margin:0 6px;flex:none}
@container desk (max-width:760px){
  .rail .tool-button{width:40px;min-width:40px;padding:0!important}.rail .tool-button .tool-label{display:none}.rail .tool-button .tool-icon{display:block}
  .rail #undo,.rail #redo,.rail #original,.rail #zoom-fit{display:none}.rail #more{display:grid;place-items:center;width:40px;min-width:40px;padding:0!important}
}
@container desk (max-width:500px){
  .rail #m-edit:not([aria-pressed=true]),.rail #m-draw:not([aria-pressed=true]),.rail #m-use:not([aria-pressed=true]),.rail .zoom-control,.rail .zoom-value{display:none}
}
/* the margin */
.step{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center;margin:0 0 14px;padding:12px 16px;border-radius:var(--r3);background:var(--sunk);font-size:13.5px;line-height:1.45}.step b{font-weight:600;flex:1;min-width:0}.step button{font-size:12.5px;color:var(--mute);padding:3px 0;min-height:24px;text-decoration:underline;text-decoration-color:var(--line2);text-underline-offset:3px}.step button:hover{color:var(--fg)}
.step.good{background:color-mix(in srgb,var(--ok) 13%,var(--surface))}.step progress{flex:1 0 100%;height:6px;margin:4px 0 2px;border:0;border-radius:3px;overflow:hidden;background:var(--line);appearance:none}.step progress::-webkit-progress-bar{background:var(--line)}.step progress::-webkit-progress-value{background:var(--ok);transition:width .5s}.step progress::-moz-progress-bar{background:var(--ok)}
.step ul{flex:1 0 100%;margin:4px 0 0;padding:0;list-style:none;font-size:13px;color:var(--fg2)}.step li{padding:6px 0;border-top:1px solid var(--line);overflow-wrap:anywhere}.step li button{all:unset;cursor:pointer;display:block;width:100%}.step li button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.part{display:flex;align-items:baseline;gap:10px;margin:0 0 10px}.part h2{font-size:23px;margin:0;flex:1}.part button{font-size:12.5px;color:var(--mute);min-height:24px;text-decoration:underline;text-decoration-color:var(--line2);text-underline-offset:3px}.part button:hover{color:var(--fg)}.note+.part,.notes>p+.part{margin-top:26px}
.note.found .n{background:none;color:var(--pen);box-shadow:inset 0 0 0 1.5px var(--pen)}.note .more{margin-top:6px;color:var(--fg2);font-size:13.5px}.note .std{margin-top:8px;font-size:12.5px;color:var(--mute)}.note .std a{color:inherit;text-underline-offset:3px}.note.found .link>p:first-child{font-weight:500}
@media (hover:hover){.note.found:not(.on) .acts{position:absolute;right:0;bottom:7px;margin:0;padding-left:12px;background:var(--bg);opacity:0}.note.found:hover .acts,.note.found:focus-within .acts{opacity:1}}
.margin{display:flex;flex-direction:column;min-height:0}
.notes{flex:1;min-height:0;overflow:auto;padding:14px 14px 24px 22px}
.notes>h2{font-size:23px;margin:0 0 12px}.notes>p{color:var(--mute);font-size:14px;margin:0 0 14px;text-wrap:pretty}
.note{position:relative;padding:12px 0 13px 36px;border-top:1px solid var(--line);font-size:14px;line-height:1.5}
.note .n{position:absolute;left:0;top:11px;min-width:24px;height:24px;padding:0 5px;border-radius:var(--r1);background:var(--pen);color:var(--pen-fg);font-weight:600;font-size:12px;line-height:24px;text-align:center}.note.done .n{background:var(--ok);color:var(--cta-fg)}
.behind{margin:0 0 14px;padding:14px 16px;border-radius:var(--r3);background:color-mix(in srgb,var(--ring1) 20%,var(--surface));font-size:13.5px;line-height:1.5}.behind p{margin:0 0 8px;text-wrap:pretty}.behind button{border:1px solid color-mix(in srgb,var(--fg) 22%,transparent);padding:6px 13px;font-weight:500}.behind button:hover{background:var(--hover)}
.note.on::before{content:"";position:absolute;inset:0 -12px;background:var(--pen-soft);border-radius:var(--r3);pointer-events:none}
.note p{margin:0;overflow-wrap:anywhere;white-space:pre-wrap}.note .where{color:var(--mute);font-size:12.5px;margin-top:3px}.note .where .mono{overflow-wrap:anywhere}
.note .said{margin-top:7px;font:italic 400 16px/1.45 var(--serif);color:var(--fg2)}
.note .acts{display:flex;gap:14px;margin-top:6px;font-size:12.5px;color:var(--mute);align-items:center}.note .acts button{font-size:12.5px;color:var(--mute);padding:3px 0;min-height:24px;text-decoration:underline;text-decoration-color:var(--line2);text-underline-offset:3px}.note .acts button:hover{color:var(--fg)}
.note .link{all:unset;cursor:pointer;display:block}.note .link:focus-visible{outline:2px solid var(--accent);outline-offset:3px;border-radius:var(--r0)}
.write{margin:0 12px 6px;padding:18px;background:var(--surface);border-radius:var(--r4);box-shadow:0 0 0 1px var(--line),0 10px 30px -18px #0000004d;flex:none;max-height:75%;overflow:auto}
.write .write-head{display:flex;align-items:flex-start;gap:8px}.write h2{flex:1;min-width:0;font-size:21px;overflow-wrap:anywhere}.write .write-close{display:grid;place-items:center;flex:none;width:32px;height:32px;padding:0;border-radius:var(--r2);color:var(--mute)}.write .write-close:hover{background:var(--hover);color:var(--fg)}.write .write-close svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}.write .from{font-size:12.5px;color:var(--mute);margin:3px 0 12px;overflow-wrap:anywhere}
.write textarea,.write input[type=text],.write input[type=number],.write select{width:100%;border:1px solid var(--field);background:var(--bg);padding:9px 11px;min-height:36px}.write textarea{min-height:84px;resize:vertical;line-height:1.5;display:block}
.write textarea:focus,.write input:focus,.write select:focus{outline:2px solid var(--accent);outline-offset:-1px}
.write .row{display:flex;gap:10px;align-items:center;margin-top:10px;flex-wrap:wrap}.quiet{color:var(--mute)!important;padding:8px 6px}.quiet:hover{color:var(--fg)!important}
.knobs{display:grid;grid-template-columns:1fr 1fr;gap:10px 12px;margin-bottom:12px}.knobs label{font-size:12.5px;color:var(--mute);display:grid;gap:4px}.knobs .colour{display:flex;gap:6px}.knobs input[type=color]{width:38px;height:36px;padding:3px;border:1px solid var(--field);flex:none}
/* what can be added, and the pictures there are */
#adds{position:absolute;z-index:4;left:50%;bottom:84px;transform:translateX(-50%);width:min(420px,calc(100% - 16px));max-height:calc(100% - 100px);display:flex;flex-direction:column;background:var(--surface);border-radius:var(--r4);padding:14px;box-shadow:0 0 0 1px var(--line2),0 24px 60px -20px #0008}
#adds .things{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}#adds .things button{display:grid;justify-items:center;gap:8px;padding:14px 4px 11px;border-radius:var(--r3)}#adds .things button:hover{background:var(--hover)}#adds svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:1.2;stroke-linecap:round;stroke-linejoin:round}
#adds .top{display:flex;align-items:center;gap:10px;margin:0 0 12px}#adds h2{font-size:21px;flex:1;margin:0 4px}#adds .adds-close{display:grid;place-items:center;width:32px;height:32px;padding:0;margin-left:auto;border-radius:var(--r2);color:var(--mute)}#adds .adds-close:hover{background:var(--hover);color:var(--fg)}#adds .adds-close svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
#adds .pics{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;overflow:auto;min-height:0;padding:2px}#adds .pics button{height:88px;padding:6px;background:var(--sunk);border-radius:var(--r3);overflow:hidden}#adds .pics button:hover{box-shadow:0 0 0 2px var(--accent)}#adds .pics img{width:100%;height:100%;object-fit:contain;display:block}
/* the toolbar by what is chosen */
#bar{position:absolute;z-index:3;display:flex;align-items:center;gap:2px;padding:4px;max-width:calc(100% - 16px);overflow-x:auto;scrollbar-width:none;background:var(--surface);border-radius:var(--r3);box-shadow:0 0 0 1px var(--line2),0 14px 34px -14px #0007,0 2px 6px #0000001a}
#bar button{min-width:36px;height:36px;padding:0 8px;display:grid;place-items:center;flex:none;border-radius:calc(var(--r3) - 4px)}#bar button:hover{background:var(--hover)}#bar svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
#bar hr{width:1px;height:20px;border:0;background:var(--line2);margin:0 4px;flex:none}#bar .bold{font-weight:700}#bar button[aria-pressed=true]{background:var(--sunk);box-shadow:inset 0 0 0 1px var(--line2)}
#bar input[type=number]{width:44px;height:32px;padding:0;text-align:center;border:1px solid var(--line2);flex:none;appearance:textfield;-moz-appearance:textfield}#bar input::-webkit-inner-spin-button{appearance:none}
#bar .dye{position:relative;width:36px;height:36px;display:grid;place-items:center;flex:none;border-radius:calc(var(--r3) - 4px)}#bar .dye:hover{background:var(--hover)}#bar .dye input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}#bar .dye:focus-within{outline:2px solid var(--accent);outline-offset:-2px}
#bar .close-selection{color:var(--mute)}#bar .close-selection:hover{color:var(--fg)}
#bar .ink{font-weight:600;font-size:15px;line-height:17px;border-bottom:4px solid var(--c);padding:0 2px}#bar .fill{width:20px;height:20px;border-radius:50%;corner-shape:round;background:linear-gradient(var(--c),var(--c)),linear-gradient(135deg,#0000 46%,var(--pen) 46% 54%,#0000 54%),var(--surface);box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--fg) 30%,transparent)}
#bar .ask{background:var(--pen);color:var(--pen-fg);font-weight:600;padding:0 14px}#bar .ask:hover{background:var(--pen);filter:brightness(1.08)}
.look{margin-top:14px;border-top:1px solid var(--line);padding-top:4px}.look summary{cursor:pointer;color:var(--fg2);font-size:13.5px;padding:8px 0;border-radius:var(--r1)}.look .from{margin:12px 0 0}.write h2+textarea{margin-top:12px}
.tidy{display:flex;flex-wrap:wrap;gap:6px}.tidy button{border:1px solid var(--line2);padding:5px 11px;min-height:32px}.tidy button:hover:not(:disabled){border-color:var(--mute)}
.send{padding:10px 12px 12px;flex:none}.send .main{width:100%;padding:11px}.send p{font-size:13px;color:var(--mute);margin:0 0 10px;text-wrap:pretty}.send p:empty{display:none}.send .quiet{width:100%;margin-top:4px}
#say{position:absolute;left:50%;bottom:86px;transform:translateX(-50%);background:var(--fg);color:var(--bg);font-size:13.5px;padding:9px 16px;border-radius:var(--r3);max-width:min(90%,440px);z-index:4}
.empty-book{max-width:560px;margin:0 auto;text-align:center}.empty-book code{display:inline-block;background:var(--sunk);padding:8px 12px;border-radius:var(--r2);font-size:12.5px;overflow-wrap:anywhere}
#to-pages,#to-marks{display:none}
@media (max-width:1440px){.open{grid-template-columns:240px minmax(0,1fr) 316px}.rail button,.rail select{padding:0 9px}.rail hr{margin:0 3px}.rail #size{width:98px}.rail #theme{width:56px}}
@media (max-width:1400px){
  .rail .tool-button{width:40px;min-width:40px;padding:0!important}.rail .tool-button .tool-label{display:none}.rail .tool-button .tool-icon{display:block}
  .rail #undo,.rail #redo,.rail #original,.rail #zoom-fit{display:none}.rail #more{display:grid;place-items:center;width:40px;min-width:40px;padding:0!important}
}
@media (max-width:1100px){.open{grid-template-columns:minmax(0,1fr) 300px}.desk{margin-left:10px}.rail-left{display:none}.rail button,.rail select{padding-left:11px;padding-right:11px}.rail hr{margin:0 3px}.open.pages>.rail-left{display:flex;position:fixed;z-index:25;inset:10px auto 10px 10px;width:min(320px,88vw);padding-top:12px;background:var(--bg);border-radius:var(--r4);box-shadow:0 0 0 1px var(--line),0 20px 60px #0005}#to-pages{display:block}}
@media (max-width:1100px){.open.pages::after{content:"";position:fixed;z-index:24;inset:0;background:#0007;backdrop-filter:blur(2px)}.open.pages #close-pages{display:grid}.open.pages .find input{padding-right:46px}.open.pages .find svg{z-index:1}}
@media (max-width:820px){
  .cover{display:block;overflow:auto}.cover .face{height:min(72dvh,600px);margin:0 6px;padding:0 20px}.lens{width:128vw}.cover .contents{overflow:visible;padding:24px 20px 60px}
  #bar .ask{order:-1;margin-right:4px}
  .open{grid-template-columns:minmax(0,1fr)}.margin{display:none}.desk{margin:0 6px 6px}.open.marks .margin{display:flex;position:fixed;z-index:25;inset:auto 6px 6px;max-height:72dvh;padding-top:14px;background:var(--bg);border-radius:var(--r4);box-shadow:0 -20px 60px #0005;overflow:hidden}#to-marks{display:block;order:-1}#to-pages{order:-2}.rail #size,.rail hr{display:none}
  .open.marks::after{content:"";position:fixed;z-index:24;inset:0;background:#0007;backdrop-filter:blur(2px)}.open.marks #close-marks{display:grid}.open.marks .notes{padding-top:36px}
  .open.marks .margin:has(.write:not([hidden])){left:auto;width:min(520px,calc(100% - 24px));inset-right:12px;bottom:72px;padding:0;background:transparent;box-shadow:none;max-height:calc(100dvh - 96px)}
  .open.marks .margin:has(.write:not([hidden]))>.notes,.open.marks .margin:has(.write:not([hidden]))>.send{display:none}.open.marks .write:not([hidden]){margin:0;max-height:calc(100dvh - 96px);padding-top:28px;box-shadow:0 0 0 1px var(--line),0 24px 60px -20px #0009}.open.marks .margin:has(.write:not([hidden])) #close-marks{top:8px;right:8px}
  .rail .tool-button{width:40px;min-width:40px;padding:0!important}.rail .tool-button .tool-label{display:none}.rail .tool-button .tool-icon{display:block}
  .rail #undo,.rail #redo,.rail #original,.rail #zoom-fit,.rail #size{display:none}.rail #more{display:grid;place-items:center;width:40px;min-width:40px;padding:0!important}
  #more-tools .tool-icon{display:block}@media (prefers-reduced-motion:reduce){#more-tools{transition:none}}
  /* what is written about stays in sight above the note */
  .open.marks .write:not([hidden]):not(:has(.knobs))~*{display:none}.write .row{flex-flow:row nowrap;justify-content:flex-start}.write .row button{width:auto;margin:0}
  .book>.brand{grid-template-columns:auto minmax(0,1fr);gap:8px;padding:8px 12px}.book>.brand nav{grid-column:1/-1;grid-row:2}.brand nav a{flex:1;text-align:center;padding:7px 8px!important}.titles{padding:10px 14px}.titles h1{font-size:26px}.titles button{font-size:20px}#view{margin:0 10px}.rail>div{justify-content:flex-start;padding:2px 5px}.rail button{padding-left:10px;padding-right:10px}.rail button,.rail select{min-height:44px}
}
`

const SCRIPT = String.raw`
const $ = (id) => document.getElementById(id), ask = window.sidecar?.fetch ? window.sidecar.fetch.bind(window.sidecar) : fetch
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) if (v != null) k in e && k !== 'list' ? (e[k] = v) : e.setAttribute(k, v); e.append(...kids.flat().filter((x) => x != null && x !== false)); return e }
const get = async (path) => { const r = await ask(path, { cache: 'no-store' }); if (!r.ok) throw new Error(await r.text()); return r.json() }
const post = async (path, body) => { const r = await ask('/book/' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(await r.text()); const d = await r.json(); now = d.now; return d }
let data = { pages: [], marks: [], findings: [], sizes: [] }, at = null, size = '1440x900', zoom = 1, mode = 'edit', original = false, now = null, known = {}, picked = null, area = null, on = null, k = 1, frame = null, scrolls = {}, editing = null, told = ''
const page = () => data.pages.find((p) => p.id === at) ?? null
const many = (n, one) => n + ' ' + one + (n === 1 ? '' : 's')
const toast = (t) => { $('say').textContent = t; $('say').hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => ($('say').hidden = true), 3600) }
/** A size by the name people have for it; its width is said only where two share the name. */
const kindOf = (s) => { const w = parseInt(s); return w < 600 ? 'Phone' : w < 1100 ? 'Tablet' : 'Desktop' }
const named = (s) => kindOf(s) + (data.sizes.filter((x) => kindOf(x) === kindOf(s)).length > 1 || !data.sizes.includes(s) ? ' ' + parseInt(s) : '')
const tell = (msg) => frame?.contentWindow?.postMessage(msg, '*')
const zoomOf = (v) => Math.min(4, Math.max(1, Math.round((Number(v) || 100) / 5) * 5 / 100))

// ---- the place: #page=<id>&size=390x844; without a page, the cover
/** On a phone, or in a narrow side pane, pages open at their phone size. */
const usual = () => (innerWidth < 700 && data.sizes.find((s) => parseInt(s) < 600)) || data.sizes[0] || '1440x900'
const readPlace = () => { const q = new URLSearchParams(location.hash.slice(1)); at = data.pages.some((p) => p.id === q.get('page')) ? q.get('page') : null; size = data.sizes.includes(q.get('size')) ? q.get('size') : usual(); zoom = zoomOf(q.get('zoom')) }
const keepPlace = (push) => { const q = new URLSearchParams(); if (at) { q.set('page', at); if (size !== usual()) q.set('size', size); if (zoom !== 1) q.set('zoom', String(Math.round(zoom * 100))) } const h = at ? '#' + q : location.pathname; if (at ? location.hash !== h : location.hash) history[push ? 'pushState' : 'replaceState'](null, '', h) }

// ---- the app as people know it: places, the screens in them, the states of each, what opens there
let tree = [], order = []
function plant() {
  const places = new Map(), byId = new Map(data.pages.map((p) => [p.id, p]))
  for (const p of data.pages) {
    const top = byId.get(p.of) ?? p, title = top.title ?? top.name
    p.is = title; p.at = top.state ?? ''; p.key = JSON.stringify([p.group, title])
    if (!places.has(p.group)) places.set(p.group, new Map())
    const screens = places.get(p.group)
    if (!screens.has(title)) screens.set(title, { title, key: p.key, all: [], states: [] })
    screens.get(title).all.push(p)
  }
  tree = [...places].map(([name, screens]) => ({ name, screens: [...screens.values()] }))
  // A light or dark twin is a switch on the page, not one more page.
  for (const s of tree.flatMap((x) => x.screens)) {
    const tops = s.all.filter((p) => !p.of), twin = (p) => p.theme && tops.find((q) => !q.theme && q.at === p.at)
    s.states = tops.filter((p) => !twin(p)).map((p) => ({ page: p, name: p.at || 'Usual', opens: s.all.filter((x) => x.of === p.id) }))
    for (const p of tops) { const main = twin(p); if (!main) continue; const [a, b] = [main, p].map((t) => [t, ...s.all.filter((x) => x.of === t.id)]); for (const x of a) { const y = b.find((y) => String(y.path ?? '') === String(x.path ?? '')); if (y) { x.twin = { id: y.id, theme: p.theme }; y.twin = { id: x.id, theme: p.theme, on: true } } } for (const y of b) y.main = a.find((x) => x.twin?.id === y.id)?.id ?? main.id }
  }
  order = tree.flatMap((x) => x.screens).flatMap((s) => s.states.flatMap((t) => [t.page, ...t.opens]))
}
const opened = (p) => p.path?.join(', ') ?? ''
const wordsFor = (p) => [p.is, p.at, opened(p)].filter(Boolean)
const openMarks = (pages) => data.marks.filter((m) => m.status !== 'done' && pages.some((p) => p.id === m.page)).length
const dot = (pages) => (openMarks(pages) ? el('span', { className: 'd' }) : pages.some((p) => /approved|asked|building/.test(p.step.state)) ? el('span', { className: 'd way' }) : pages.some((p) => p.step.state === 'redrawn') ? el('span', { className: 'd changed' }) : foundOn(pages) ? el('span', { className: 'd found' }) : null)
const STEP = { redrawn: 'redrawn', approved: 'approved', asked: 'sent to build', building: 'being built' }
const foundOn = (pages) => data.findings.filter((f) => pages.some((p) => p.id === f.page)).length
const aloud = (name, pages) => { const n = openMarks(pages), s = pages.map((p) => STEP[p.step.state]).find(Boolean), f = foundOn(pages); return name + (n ? ', ' + many(n, 'open mark') : s ? ', ' + s : f ? ', ' + many(f, 'finding') : '') }
const leaf = (p, name, className, pages = [p]) => el('button', { type: 'button', className, 'data-page': p.id, 'aria-current': String(p.id === shown()), 'aria-label': aloud(name, pages), onclick: () => { document.querySelector('.open').classList.remove('pages'); go(p.id) } }, el('span', { className: 't', textContent: name }), dot(pages))
const shown = () => page()?.main ?? at
/** The small picture of a page. Kept, so that the list drawn again doesn't load it again. */
const shots = new Map()
const shotOf = (id) => { const v = data.thumbs?.[id]; if (!v) return null; let s = shots.get(id); if (!s) { shots.set(id, (s = { i: el('img', { className: 'shot', alt: '' }) })); s.i.onerror = () => { s.v = null; s.i.style.visibility = 'hidden' }; s.i.onload = () => (s.i.style.visibility = '') } if (s.v !== v) { s.v = v; s.i.src = '/book/thumb/' + id + '?v=' + v } return s.i }
function contents(words = []) {
  const p = page()
  if (words.length) {
    // Found pages say where they are, for the screen is not above them.
    const hits = order.filter((x) => { const t = [x.group, ...wordsFor(x)].join(' ').toLowerCase(); return words.every((w) => t.includes(w)) }), out = []; let group = null
    for (const x of hits) { if (x.group !== group) out.push(el('h2', { textContent: group = x.group })); const [is, ...more] = wordsFor(x), b = leaf(x, [is, ...more].join(', '), 'hit'); b.firstChild.replaceChildren(is, ...(more.length ? [el('small', { textContent: more.join(', ') })] : [])); out.push(b) }
    return out
  }
  return tree.flatMap(({ name, screens }) => [el('h2', { textContent: name }), ...screens.map((s) => {
    const inside = p?.key === s.key, states = s.states, first = states[0].page, deep = states.length > 1 || (inside && states[0].opens.length)
    const head = leaf(first, s.title, 'screen', inside && deep ? [] : s.all)
    if (!inside) { if (states.length > 1) head.append(el('span', { className: 'many', textContent: many(states.length, 'state') })); return head }
    if (!deep) return el('div', { className: 'here' }, head)
    head.setAttribute('aria-expanded', 'true'); head.removeAttribute('aria-current')
    const now = states.find((t) => t.page.id === shown() || t.opens.some((o) => o.id === shown())) ?? states[0]
    return el('div', { className: 'here' }, head, ...(states.length > 1 ? states.map((t) => leaf(t.page, t.name, 'state' + (t === now ? ' in' : ''), [t.page, ...(t === now ? [] : t.opens)])) : []),
      now.opens.length ? el('h3', { textContent: 'Opens from here' }) : null, ...now.opens.map((o) => leaf(o, opened(o), 'state')))
  })])
}
const drawList = () => {
  const c = contents($('q').value.toLowerCase().split(/\s+/).filter(Boolean)), top = $('list').scrollTop
  $('list').replaceChildren(...(c.length ? c : [el('p', { textContent: 'No screen has those words.' })])); $('list').scrollTop = top
  const r = $('list').querySelector('[aria-current=true]'), a = r?.getBoundingClientRect(), b = $('list').getBoundingClientRect()
  if (r && drawList.at !== at && (a.top < b.top + 20 || a.bottom > b.bottom - 40)) $('list').scrollTop += a.top - b.top - b.height / 3
  drawList.at = at
  for (const b of $('list').querySelectorAll('[data-page]')) { const i = shotOf(b.dataset.page); if (i) { b.prepend(i); b.classList.add('has') } }
}
function draw() {
  const p = page()
  document.title = (p ? p.name + ', ' : '') + data.name + ', Loupe booklet'
  $('name').textContent = data.name
  document.querySelector('.cover').hidden = !!p; document.querySelector('.open').hidden = !p
  if (!p) {
    frame = null; $('view').replaceChildren(); picked = area = null
    const n = tree.reduce((k, x) => k + x.screens.length, 0), left = data.marks.filter((m) => m.status !== 'done').length, changed = data.pages.filter((x) => /redrawn|approved|asked|building/.test(x.step.state)).length, found = data.findings.length
    $('title').textContent = data.name
    $('sub').textContent = n ? 'The whole app in ' + many(n, 'screen') + ', to mark, redraw and hand over.' + (left || changed || found ? ' ' + [found && many(found, 'thing') + ' found', changed && many(changed, 'page') + ' redrawn', left && many(left, 'mark') + ' open'].filter(Boolean).join(', ') + '.' : '') : 'The booklet is empty. Copy the running app into it:'
    $('begin').hidden = !n; $('how').hidden = !!n; $('how-code').textContent = data.command
    $('cover-list').replaceChildren(...contents()); $('cover-list').hidden = !n
    return
  }
  drawList()
  $('titles').replaceChildren(el('h1', { textContent: p.is }), ...(p.at ? [p.of ? el('button', { type: 'button', textContent: p.at, title: 'Back to this state', onclick: () => go(p.of) }) : el('span', { textContent: p.at })] : []), ...(p.of ? [el('span', { textContent: opened(p) })] : []))
  $('theme').hidden = !data.pages.some((x) => x.twin); $('theme').disabled = !p.twin; if (!p.twin) $('theme').setAttribute('aria-pressed', 'false'); else { $('theme').textContent = p.twin.theme === 'light' ? 'Light' : 'Dark'; $('theme').setAttribute('aria-pressed', String(!!p.twin.on)) }
  for (const m of ['edit', 'draw', 'use']) $('m-' + m).setAttribute('aria-pressed', String(mode === m && !original))
  for (const m of ['draw', 'edit']) $('m-' + m).disabled = original
  for (const [id, by, say] of [['back', -1, 'Previous'], ['on', 1, 'Next']]) { const to = beside(by), t = to ? say + ': ' + wordsFor(to).join(', ') : say + ' page'; $(id).disabled = !to; $(id).title = t + (by < 0 ? ' (←)' : ' (→)'); $(id).setAttribute('aria-label', t) }
  $('undo').disabled = original || !p.back; $('redo').disabled = original || !p.on
  $('original').disabled = !p.changed && !original; $('original').setAttribute('aria-pressed', String(original))
  $('size').replaceChildren(...data.sizes.map((s) => new Option(named(s), s, s === size, s === size)))
  $('more-size').replaceChildren(...data.sizes.map((s) => new Option(named(s), s, s === size, s === size)))
  $('size').title = size.replace('x', ' × ') + ' pixels'
  $('more-size').title = $('size').title
  drawZoom()
  drawMore()
  margin()
}

// ---- the margin: what is written about what is chosen, then the marks
const source = (e) => { const c = e?.chain?.map((n) => known[n]).find(Boolean); return e?.component || c ? { component: e?.component ?? c?.component ?? [], file: e?.source?.file ?? c?.file, line: e?.source?.line ?? c?.line } : { component: [], file: e?.source?.file, line: e?.source?.line } }
const fromLine = (e) => { const s = source(e); return [s.component?.length ? s.component.join(' in ') : '', s.file ? el('span', { className: 'mono', textContent: s.file + (s.line ? ':' + s.line : '') }) : ''].filter(Boolean).flatMap((x, i) => (i ? [', ', x] : [x])) }
// A part that holds other things goes by its kind alone: its words would be all of theirs.
const titleOf = (e) => (e.text && (e.plain || e.text.length <= 44) ? e.what + ' “' + (e.text.length > 44 ? e.text.slice(0, 42) + '…' : e.text) + '”' : e.what)
let form = ''
function margin() {
  const want = JSON.stringify([at, mode, editing, picked && [picked.lp, mode === 'edit' && picked.look], !!area])
  if (want !== form) { form = want; writing() }
  const here = data.marks.filter((m) => m.page === at), rest = data.marks.filter((m) => m.page !== at && m.status !== 'done').length, sent = data.marks.filter((m) => m.status === 'sent').length, fresh = data.marks.filter((m) => m.status === 'saved').length
  const behind = page()?.behind && !original && !/approved|asked|building/.test(page().step.state) ? el('div', { className: 'behind' }, el('p', { textContent: 'The app has changed since you redrew this page. Your drawing is kept.' }), el('button', { type: 'button', textContent: 'Use the new version', onclick: async () => { try { await post('fresh', { page: at }); drawn = ''; await load() } catch (e) { toast(e.message) } } })) : null
  const found = data.findings.filter((f) => f.page === at), told2 = here.filter((m) => !m.built), inApp = here.length - told2.length, step = stepOf()
  $('notes').replaceChildren(...[behind, step,
    found.length ? el('div', { className: 'part' }, el('h2', { textContent: 'Found here' }), found.length > 1 ? el('button', { type: 'button', textContent: 'Fix all ' + found.length, onclick: () => answer(found, true) }) : null) : null, ...found.map(foundNote),
    told2.length || !(found.length || step || picked || area) ? el('div', { className: 'part' }, el('h2', { textContent: told2.length ? 'Your marks' : 'Click anything to change it' })) : null,
    told2.length || found.length || step || picked || area ? null : el('p', { textContent: 'Double-click words to rewrite them. Drag things to move them. Add puts in words, pictures and shapes. For anything bigger, mark it and say what you want.' }), ...told2.map(noteOf),
    inApp ? el('p', { textContent: many(inApp, 'mark') + (inApp === 1 ? ' is' : ' are') + ' in the app now.', style: 'margin-top:14px' }) : null, rest ? el('p', { textContent: many(rest, 'open mark') + ' on other pages.', style: 'margin-top:14px' }) : null].filter(Boolean))
  // One button: whatever comes next on the way of this page into the app.
  const s = page()?.step ?? {}, by = (x) => data.pages.filter((p) => p.step.state === x).length, ready = by('approved'), asked = by('asked'), waits = here.some((m) => m.status === 'sent')
  next = fresh ? { say: 'Redraw', do: () => give('send'), pen: true, note: many(fresh, 'mark') + ' to redraw.' }
    : /redrawn|themed/.test(s.state) ? { say: 'Approve', do: () => approve(false), note: told || (page().check === 'worse' ? 'Something got worse. Fix it first, or approve it as it is.' : 'Approved, it can be built into the app.') }
      : ready ? { say: 'Build ' + many(ready, 'page'), do: () => give('build'), note: told || 'Into the app’s own code.' }
        : waits ? { say: 'Send again', what: 'send', do: () => give('send'), note: told || many(sent, 'mark') + ' sent, not read yet.', copy: true }
          : s.state === 'asked' ? { say: 'Send again', what: 'build', do: () => give('build'), note: told || many(asked, 'page') + ' sent, not taken up yet.', copy: true }
            : s.check ? { say: s.check === 'asked' ? 'Send again' : 'Being reviewed', what: 'check', do: () => give('check'), off: s.check !== 'asked', note: told || (s.check === 'asked' ? 'Asked for a review, not taken up yet.' : 'What is found shows here.'), copy: s.check === 'asked' }
              : { say: page()?.seen ? 'Review it again' : 'Review this page', do: () => give('check'), note: told || (data.waiting ? 'The agent is waiting for you.' : '') }
  $('send').textContent = next.say; $('send').disabled = !!next.off; $('send').classList.toggle('pen', !!next.pen)
  $('told').textContent = next.note ?? ''
  $('copy').hidden = !next.copy
  $('also').hidden = !(ready && /redrawn|themed/.test(s.state) && !fresh); $('also').textContent = 'Build the ' + many(ready, 'approved page')
  const n = found.length + told2.length; $('to-marks').querySelector('.tool-label').textContent = 'Marks' + (n ? ' ' + n : ''); $('to-marks').setAttribute('aria-label', 'Marks' + (n ? ' ' + n : ''))
}
let next = {}, open = null
const quiet = (label, onclick) => el('button', { type: 'button', textContent: label, onclick })
const approve = async (back) => { try { told = ''; await post('approve', { page: at, back }); await load() } catch (e) { toast(e.message) } }
/** Where this page is, once it is on its way. */
function stepOf() {
  const s = page()?.step, c = page()?.check
  if (!s || original) return null
  // Nobody asks for the check, so it says that it was done, and what came of it.
  const check = { due: 'Checking what changed…', good: 'Checked. Nothing got worse.', worse: 'Checked. Something got worse.', failed: 'This page couldn’t be checked.' }[c]
  if (/redrawn|themed/.test(s.state)) return check ? el('div', { className: 'step' + (c === 'good' ? ' good' : ''), role: 'status' }, el('b', { textContent: check })) : null
  if (s.state === 'approved') return el('div', { className: 'step good' }, el('b', { textContent: 'Approved' }), quiet('Not yet', () => approve(true)))
  if (s.state === 'asked') return el('div', { className: 'step good' }, el('b', { textContent: 'Sent to be built' }), quiet('Take it back', () => approve(true)))
  if (s.state === 'built') return el('div', { className: 'step good' }, el('b', { textContent: 'Built. This page is the app again.' }), check ? el('span', { textContent: check, style: 'flex:1 0 100%' }) : null)
  if (s.state !== 'building') return null
  const m = s.match, done = Math.round((m?.progress ?? 0) * 100), here = (m?.areas ?? []).filter((a) => a.at === size), there = (m?.areas ?? []).length - here.length
  return el('div', { className: 'step good' }, el('b', { textContent: !m ? 'Being built' : done > 97 ? 'As drawn, but something else differs' : 'Being built, ' + done + '% there' }), m ? quiet('Good enough', async () => { try { await post('accept', { page: at }); drawn = ''; await load() } catch (e) { toast(e.message) } }) : quiet('Stop', () => approve(true)),
    el('progress', { max: 100, value: done, 'aria-label': 'How near the app is' }),
    m?.areas.length ? el('ul', {}, ...here.slice(0, 4).map((a) => el('li', {}, el('button', { type: 'button', textContent: a.say, onclick: () => tell({ loupe: 'show', lp: a.lp, area: a.box }) }))), there || here.length > 4 ? el('li', { textContent: many(there + Math.max(0, here.length - 4), 'more difference') + (here.length ? '' : ' at another size') }) : null) : null)
}

// ---- what a review found on this page
/** A finding is lettered as marks are numbered, the same on the page and beside it. */
const letterOf = (f) => { const i = data.findings.filter((x) => x.page === f.page).indexOf(f); return String.fromCharCode(65 + (i % 26)) + (i > 25 ? Math.floor(i / 26) : '') }
const keyOf = (f) => f.run + '/' + f.id, asks = new Map(); let askId = 0
// A page that is still loading can't answer yet.
const elementsOf = async (list) => (await frame?.up, new Promise((r) => { const id = ++askId; asks.set(id, r); tell({ loupe: 'find', ask: id, selectors: list.map((f) => f.selector) }); setTimeout(() => { if (asks.delete(id)) r(list.map(() => null)) }, 6000) }))
async function answer(list, accept) {
  const elements = accept && !original ? await elementsOf(list) : []
  try { told = ''; await post('finding', { page: at, accept, items: list.map((f, i) => ({ run: f.run, id: f.id, element: elements[i] ?? null })) }); open = null; await load() } catch (e) { toast(e.message) }
}
function foundNote(f) {
  const key = keyOf(f), mine = open === key
  return el('div', { className: 'note found' + (mine ? ' on' : ''), 'data-id': key }, el('span', { className: 'n', 'aria-hidden': 'true', textContent: letterOf(f) }),
    el('button', { type: 'button', className: 'link', 'aria-expanded': String(mine), onclick: () => { open = mine ? null : key; on = null; margin(); tell({ loupe: 'set', marks: marksIn() }); if (!mine) tell({ loupe: 'show', selector: f.selector }) } }, el('p', { textContent: f.title }), el('p', { className: 'where', textContent: ({ high: 'Serious', medium: 'Worth fixing', low: 'Small' }[f.severity] ?? '') + (f.run === 'check' && f.size !== size ? ', on ' + named(f.size).toLowerCase() : '') })),
    mine ? el('div', { className: 'more' }, f.detail ? el('p', { textContent: f.detail }) : null, f.fix ? el('p', { textContent: f.fix, style: 'margin-top:6px' }) : null, f.standard ? el('p', { className: 'std' }, el('a', { href: f.standard.url, target: '_blank', rel: 'noopener', textContent: f.standard.name }), f.standard.says ? ': ' + f.standard.says : '') : null) : null,
    el('div', { className: 'acts' }, quiet('Fix it', () => answer([f], true)), quiet('Leave it', () => answer([f], false))))
}
const STATE = { saved: 'Not sent', sent: 'Sent', read: 'Being done', done: 'Done' }
function noteOf(m) {
  const box = el('div', { className: 'note' + (m.status === 'done' ? ' done' : '') + (on === m.id ? ' on' : ''), 'data-id': m.id })
  box.append(el('span', { className: 'n', textContent: m.id.slice(1) }))
  if (editing === m.id) {
    const t = el('textarea', { value: m.note, rows: 3, style: 'width:100%;border:1px solid var(--field);padding:8px', 'aria-label': 'Change mark ' + m.id })
    const save = async () => { try { await post('marks', { change: m.id, note: t.value }); editing = null; await load() } catch (e) { toast(e.message) } }
    t.onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save(); if (e.key === 'Escape') { editing = null; margin() } }
    box.append(t, el('div', { className: 'acts' }, el('button', { type: 'button', textContent: 'Save', onclick: save }), el('button', { type: 'button', textContent: 'Leave it', onclick: () => { editing = null; margin() } })))
    setTimeout(() => t.focus()); return box
  }
  box.append(el('button', { type: 'button', className: 'link', onclick: () => show(m) }, el('p', { textContent: m.note }), el('p', { className: 'where' }, m.element ? [m.element.what, ...fromLine(m.element).flatMap((x) => [', ', x])] : (m.area ? 'An area, ' : 'The page, ') + named(m.size).toLowerCase())))
  if (m.answer) box.append(el('p', { className: 'said', textContent: m.answer }))
  box.append(el('div', { className: 'acts' }, el('span', { textContent: STATE[m.status] }),
    m.status === 'done' ? el('button', { type: 'button', textContent: 'Not quite', onclick: async () => { await act({ reopen: m.id }); editing = m.id; margin() } }) : el('button', { type: 'button', textContent: 'Change', onclick: () => { editing = m.id; margin() } }),
    el('button', { type: 'button', textContent: 'Remove', onclick: () => act({ remove: m.id }) })))
  return box
}
const act = async (body) => { try { told = ''; await post('marks', body); await load() } catch (e) { toast(e.message) } }
function show(m, scroll = true) { on = m.id; open = null; if (m.size !== size && data.sizes.includes(m.size) && !m.element) { size = m.size; keepPlace(); fit() } margin(); tell({ loupe: 'set', marks: marksIn() }); if (scroll) tell({ loupe: 'show', lp: m.element?.lp, selector: m.element?.selector, area: m.area }); const n = $('notes').querySelector('.on'); n?.scrollIntoView({ block: 'nearest' }) }

function writing() {
  const w = $('write'), p = page()
  w.hidden = !(picked || area) || original
  if (w.hidden) return w.replaceChildren()
  // What is being written stays when the look of the same thing changes beside it.
  const about = at + ' ' + (picked?.lp ?? 'area'), old = w.querySelector('textarea'), kept = w.dataset.of === about ? old?.value ?? '' : '', held = w.dataset.of === about && w.contains(document.activeElement) ? [...w.querySelectorAll('button,input,select,textarea')].indexOf(document.activeElement) : -1
  w.dataset.of = about
  const t = el('textarea', { placeholder: 'What should change?', 'aria-label': 'What should change?', value: kept })
  const add = async () => { if (!t.value.trim()) return t.focus(); try { told = ''; const d = await post('marks', { add: { page: p.id, size, note: t.value, element: picked, area } }); on = d.mark.id; clear(); await load() } catch (e) { toast('Not saved: ' + e.message) } }
  t.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); add() } if (e.key === 'Escape') { e.preventDefault(); clear(); margin() } }
  w.replaceChildren(el('div', { className: 'write-head' }, el('h2', { textContent: picked ? titleOf(picked) : 'This area' }), el('button', { type: 'button', className: 'write-close', title: 'Close editor', 'aria-label': 'Close editor', onclick: () => { clear(); closeMarks(true); margin() } }, pic('M3.5 3.5 12.5 12.5M12.5 3.5 3.5 12.5'))), t, el('div', { className: 'row' }, el('button', { type: 'button', className: 'main pen', textContent: 'Mark it', onclick: add }), el('button', { type: 'button', className: 'quiet', textContent: 'Cancel', onclick: () => { clear(); margin() } })), ...(picked ? [knobs()] : []))
  if (held >= 0) w.querySelectorAll('button,input,select,textarea')[held]?.focus()
  // Something chosen can be dragged, typed in or deleted, so the keys stay with the page.
  if (picked) return
  document.querySelector('.open').classList.add('marks')
  setTimeout(() => t.focus())
}
const clear = () => { picked = area = null; bar(); tell({ loupe: 'set', chosen: null, area: null }) }

// ---- designing by hand
const hex = (c) => { const m = /rgba?\(([\d.]+),? ([\d.]+),? ([\d.]+)(?:[,/ ]+([\d.]+))?/.exec(c); return !m || m[4] === '0' ? '' : '#' + [1, 2, 3].map((i) => Math.round(m[i]).toString(16).padStart(2, '0')).join('') }
const px = (v) => (Number.isFinite(parseFloat(v)) ? String(Math.round(parseFloat(v) * 10) / 10) : '')
let saving = Promise.resolve(), fresh1 = null // what was just added: chosen once the page shows it
const change = (op, element = picked, redraw = false) => (saving = saving.then(async () => { try { const d = await post('edit', { page: at, op, element, seen: original ? null : drawn.split('@')[1] }); if (d.made) fresh1 = { lp: d.made, type: op.op === 'add' && /heading|text|button/.test(op.kind) }; Object.assign(page() ?? {}, d.history); if (redraw) { drawn = ''; await load() } else { drawn = stamp(); draw() } } catch (e) { toast(e.message); drawn = ''; show1() } }))
const setLook = (lp) => (props, keep) => { tell({ loupe: 'style', lp, props, tell: keep }); if (keep) change({ op: 'style', lp, props }) }
const whole = () => picked?.what === 'Page'
const twice = () => { if (picked && !whole()) change({ op: 'copy', lp: picked.lp }, picked, true) }
const drop = () => { if (!picked || whole()) return; const was = picked; clear(); margin(); change({ op: 'remove', lp: was.lp }, was, true); toast('Deleted. Undo brings it back.') }
/** The small toolbar by what is chosen: what one reaches for most, where one is looking. */
let spot = null, barred = ''
const pic = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', d); s.append(p); return s }
const PICS = { less: 'M3.5 8h9', more: 'M3.5 8h9M8 3.5v9', left: 'M2.5 4h11M2.5 8h6.5M2.5 12h9', center: 'M2.5 4h11M4.8 8h6.4M3.5 12h9', right: 'M2.5 4h11M7 8h6.5M4.5 12h9', type: 'M3 13l.7-2.9L10.9 3l2.1 2.1-7.1 7.2zM9.4 4.5l2.1 2.1', copy: 'M5.5 5.5h8v8h-8zM10.5 5.5v-3h-8v8h3', swap: 'M2.5 3h11v10h-11zM2.8 11l3-3.2 2.4 2.4 2-1.9 3 2.8M10.4 6.1h.1', bin: 'M2.5 4.5h11M6 4.5v-2h4v2M4 4.5l.6 9h6.8l.6-9', close: 'M3.5 3.5 12.5 12.5M12.5 3.5 3.5 12.5' }
function bar() {
  const b = $('bar'), e = picked, show = e && spot && !original && mode === 'edit'
  if (!show) { b.hidden = true; barred = ''; return }
  const want = JSON.stringify([at, e.lp, e.look, e.plain, e.text, e.pic])
  if (want !== barred) {
    const held = b.contains(document.activeElement) ? document.activeElement.title : '', L = e.look, set = setLook(e.lp), words = e.plain && !!e.text
    const icon = (name, title, onclick, more = {}) => el('button', { type: 'button', title, 'aria-label': title, onclick, ...more }, pic(PICS[name]))
    const colour = (title, prop, face) => { const c = el('input', { type: 'color', value: hex(L[prop]) || '#ffffff', title, 'aria-label': title }); c.oninput = () => { face.style.setProperty('--c', c.value); set({ [prop]: c.value }) }; c.onchange = () => set({ [prop]: c.value }, true); face.style.setProperty('--c', hex(L[prop]) || 'transparent'); return el('label', { className: 'dye' }, face, c) }
    const now = Math.round(parseFloat(L['font-size'])) || 16, side = { center: 'center', right: 'right', end: 'right' }[L['text-align']] ?? 'left', bold = Number(L['font-weight']) >= 600
    const n = el('input', { type: 'number', value: now, min: 6, title: 'Text size', 'aria-label': 'Text size' }); n.onchange = () => { if (Number(n.value) >= 1) set({ 'font-size': Number(n.value) + 'px' }, true) }
    const by = (d) => () => set({ 'font-size': Math.max(6, now + d) + 'px' }, true), line = () => el('hr')
    b.replaceChildren(...(words ? [icon('type', 'Rewrite the words', () => { frame.focus(); tell({ loupe: 'type' }) }), line(), icon('less', 'Smaller text', by(-2)), n, icon('more', 'Larger text', by(2)), el('button', { type: 'button', className: 'bold', textContent: 'B', title: 'Bold', 'aria-label': 'Bold', 'aria-pressed': String(bold), onclick: () => set({ 'font-weight': bold ? '400' : '700' }, true) }), colour('Text colour', 'color', el('span', { className: 'ink', textContent: 'A' })), ...(/^inline/.test(L.display) ? [] : [icon(side, 'Align: ' + { left: 'left', center: 'centre', right: 'right' }[side], () => set({ 'text-align': { left: 'center', center: 'right', right: 'left' }[side] }, true))])] : []),
      ...(e.pic ? [icon('swap', 'Replace the picture', () => pictures(e.lp)), line()] : []), colour('Background colour', 'background-color', el('span', { className: 'fill' })), ...(whole() ? [] : [line(), icon('copy', 'Duplicate (Ctrl+D)', twice), icon('bin', 'Delete (Del)', drop)]), line(),
      el('button', { type: 'button', className: 'ask', textContent: 'Mark it', title: 'Say what should change, and your agent redraws it', onclick: () => { document.querySelector('.open').classList.add('marks'); $('write').querySelector('textarea')?.focus() } }), icon('close', 'Close selection', () => { clear(); margin() }, { className: 'close-selection' }))
    if (held) [...b.querySelectorAll('button,input')].find((x) => x.title === held)?.focus()
    barred = want
  }
  b.hidden = false
  // Above what is chosen, or below it, or at its top when it fills the desk.
  const d = b.parentElement.getBoundingClientRect(), f = frame.getBoundingClientRect(), [x, y, w, h] = spot.map((v) => v / k), top = f.top - d.top + y, end = top + h, W = b.offsetWidth, H = b.offsetHeight, last = $('view').offsetTop + $('view').offsetHeight
  const t = top - H - 12 >= 8 ? top - H - 12 : end + 38 + H <= last ? end + 38 : Math.max(8, top + 10)
  b.hidden = end < $('view').offsetTop || top > last
  b.style.left = Math.min(Math.max(f.left - d.left + x + w / 2 - W / 2, 8), Math.max(8, d.width - W - 8)) + 'px'; b.style.top = Math.min(t, last - H) + 'px'
}
// ---- adding things
const THINGS = [['heading', 'Heading', 'M4 3v10M12 3v10M4 8h8'], ['text', 'Text', 'M3 4h10M3 8h10M3 12h6'], ['button', 'Button', 'M3.5 5h9a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM6 8h4'], ['picture', 'Picture', PICS.swap], ['box', 'Box', 'M4.5 3h7A1.5 1.5 0 0 1 13 4.5v7a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 11.5v-7A1.5 1.5 0 0 1 4.5 3z'], ['circle', 'Circle', 'M8 2.8a5.2 5.2 0 1 1 0 10.4A5.2 5.2 0 0 1 8 2.8z'], ['line', 'Line', 'M2 8h12']]
const shut = (back) => { const a = $('adds'); if (a.hidden) return; a.hidden = true; $('add').setAttribute('aria-expanded', 'false'); if (back) $('add').focus() }
const open1 = (...kids) => { const a = $('adds'), close = el('button', { type: 'button', className: 'adds-close', title: 'Close', 'aria-label': 'Close add panel', onclick: () => shut(true) }, pic(PICS.close)); a.replaceChildren(close, ...kids.filter(Boolean)); a.hidden = false; $('add').setAttribute('aria-expanded', 'true'); a.querySelector('button:not(.adds-close)')?.focus() }
/** Things go on the page as it is drawn, in Edit. */
const ready1 = async () => { if (mode !== 'edit' || original) setMode('edit'); await frame.up }
const put = async (msg) => { shut(); await saving; await ready1(); tell(msg) }
const adds = () => (!$('adds').hidden ? shut(true) : open1(el('div', { className: 'things' }, ...THINGS.map(([kind, label, d]) => el('button', { type: 'button', onclick: () => (kind === 'picture' ? pictures() : put({ loupe: 'add', kind })) }, pic(d), label)))))
/** Choose a picture: one's own, or one the app has. For the picture numbered lp, or as a new one. */
async function pictures(lp = null) {
  const use = (src, name) => put(lp == null ? { loupe: 'add', kind: 'picture', src, name } : { loupe: 'swap', lp, src, name }), list = await get('/book/pictures.json').catch(() => [])
  const file = el('input', { type: 'file', accept: 'image/*', hidden: true }); file.onchange = () => file.files[0] && bring(file.files[0], use)
  open1(el('div', { className: 'top' }, el('h2', { textContent: lp == null ? 'Add a picture' : 'Replace the picture' }), el('button', { type: 'button', className: 'main', textContent: 'Upload', onclick: () => file.click() }), file), list.length ? el('div', { className: 'pics scrolls' }, ...list.map((x, i) => el('button', { type: 'button', 'aria-label': (x.mine ? 'Your picture ' : 'Picture ') + (i + 1), onclick: () => use(x.src) }, el('img', { src: x.src, alt: '', loading: 'lazy' })))) : null)
}
/** A picture from the computer. A large photo is made smaller first: no page needs all of it. */
async function bring(file, use) {
  try {
    let blob = file
    if (file.size > 1.2e6 && !/svg|gif/.test(file.type)) {
      const b = await createImageBitmap(file), s = Math.min(1, 2400 / Math.max(b.width, b.height)), c = el('canvas', { width: Math.round(b.width * s), height: Math.round(b.height * s) })
      c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); const less = await new Promise((r) => c.toBlob(r, 'image/webp', 0.86)); if (less && less.size < file.size) blob = less
    }
    const data = await new Promise((r, no) => { const f = new FileReader(); f.onload = () => r(f.result.slice(f.result.indexOf(',') + 1)); f.onerror = () => no(new Error('It could not be read')); f.readAsDataURL(blob) })
    use((await post('picture', { data })).src, file.name)
  } catch (e) { toast('Not added: ' + (e.name === 'InvalidStateError' ? 'that picture could not be opened' : e.message)) }
}
const dropped = (file, lp) => bring(file, (src, name) => put(lp == null ? { loupe: 'add', kind: 'picture', src, name } : { loupe: 'swap', lp, src, name }))
let wideOpen = false
function knobs() {
  const L = picked.look, lp = picked.lp, set = setLook(lp)
  const number = (label, prop, props = [prop]) => { const i = el('input', { type: 'number', value: px(L[prop]), min: 0, step: 1 }), of = () => Object.fromEntries(props.map((x) => [x, i.value === '' ? '' : i.value + 'px'])); i.oninput = () => set(of()); i.onchange = () => set(of(), true); return el('label', {}, label, i) }
  const colour = (label, prop) => { const v = hex(L[prop]), t = el('input', { type: 'text', value: v, placeholder: 'None', spellcheck: false }), c = el('input', { type: 'color', value: v || '#ffffff', 'aria-label': label + ', choose' }); c.oninput = () => { t.value = c.value; set({ [prop]: c.value }) }; c.onchange = () => set({ [prop]: c.value }, true); t.onchange = () => { if (!t.value || CSS.supports('color', t.value)) set({ [prop]: t.value }, true); else toast('That is no colour') }; return el('label', {}, label, el('span', { className: 'colour' }, c, t)) }
  const weight = el('select', {}, ...[300, 400, 500, 600, 700, 800].map((n) => new Option({ 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Heavy' }[n], n, false, String(n) === L['font-weight']))); weight.onchange = () => set({ 'font-weight': weight.value }, true)
  const said = (e) => { const t = el('input', { type: 'text', value: e.alt, placeholder: 'What it shows' }); t.onchange = () => { picked.alt = t.value; change({ op: 'alt', lp: e.lp, text: t.value }) }; return el('label', { style: 'grid-column:1/-1' }, 'Description, for people who can’t see it', t) }
  const move = (to, after) => change({ op: 'move', lp, to, after }, picked, true)
  const from = fromLine(picked), box = el('details', { className: 'look', open: wideOpen }, el('summary', { textContent: 'More settings' }), el('div', { className: 'knobs' }, number('Text size', 'font-size'), el('label', {}, 'Weight', weight), colour('Text colour', 'color'), colour('Background', 'background-color'), number('Space above and below', 'padding-top', ['padding-top', 'padding-bottom']), number('Space at the sides', 'padding-left', ['padding-left', 'padding-right']), number('Round corners', 'border-radius'), /flex|grid/.test(L.display) ? number('Space between', 'gap') : null, picked.alt != null ? said(picked) : null),
    el('div', { className: 'tidy' }, el('button', { type: 'button', textContent: 'Move back', disabled: picked.before == null, onclick: () => move(picked.before, false) }), el('button', { type: 'button', textContent: 'Move forward', disabled: picked.after == null, onclick: () => move(picked.after, true) })), from.length ? el('p', { className: 'from' }, 'In the code: ', from) : null)
  box.ontoggle = () => { wideOpen = box.open }
  return box
}

// ---- the page on the desk
const wh = () => size.split('x').map(Number)
function fit() {
  const box = $('view').getBoundingClientRect(), [w, h] = wh(), sheet = $('view').firstChild
  if (!sheet || !box.width) return
  // Wide pages fill the desk; what is lower is scrolled to.
  const base = Math.min(1, box.width / w), s = base * zoom, high = Math.min(h * base, box.height)
  k = 1 / s
  Object.assign(sheet.style, { width: w * s + 'px', height: high * zoom + 'px', left: Math.max(0, (box.width - w * s) / 2) + 'px', top: Math.max(0, Math.min(60, (box.height - high * zoom) / 3)) + 'px' })
  for (const f of sheet.children) Object.assign(f.style, { width: w + 'px', height: high / base + 'px', transform: 'scale(' + s + ')' })
  tell({ loupe: 'set', k }); bar()
}
function drawZoom() {
  $('zoom-out').disabled = zoom <= 1; $('zoom-in').disabled = zoom >= 4
  $('zoom-fit').disabled = $('more-fit').disabled = zoom === 1; $('zoom-value').textContent = Math.round(zoom * 100) + '%'
}
function drawMore() {
  for (const id of ['m-edit', 'm-draw', 'm-use']) $('more-' + id).setAttribute('aria-pressed', $(id).getAttribute('aria-pressed'))
  for (const id of ['undo', 'redo', 'original']) $('more-' + id).disabled = $(id).disabled
  $('more-undo').title = $('undo').title; $('more-redo').title = $('redo').title; $('more-original').title = $('original').title
  $('more-zoom-out').disabled = zoom <= 1; $('more-zoom-in').disabled = zoom >= 4; $('more-zoom-value').textContent = Math.round(zoom * 100) + '%'
  $('more-size').value = size
}
function closeMore(back = false) {
  $('more-tools').classList.remove('open'); $('more').setAttribute('aria-expanded', 'false')
  $('more-tools').setAttribute('aria-hidden', 'true')
  if (back) $('more').focus()
}
function toggleMore() {
  const open = !$('more-tools').classList.contains('open')
  if (open) { drawMore(); $('more-tools').classList.add('open'); $('more-tools').setAttribute('aria-hidden', 'false'); $('more').setAttribute('aria-expanded', 'true'); ($('more-tools').querySelector('[role=menuitem]:not(#close-more):not(:disabled)') ?? $('close-more')).focus() }
  else closeMore(true)
}
function closePages(back = false) {
  document.querySelector('.open').classList.remove('pages')
  $('to-pages').setAttribute('aria-expanded', 'false')
  if (back) $('to-pages').focus()
}
function closeMarks(back = false) {
  document.querySelector('.open').classList.remove('marks')
  $('to-marks').setAttribute('aria-expanded', 'false')
  if (back) $('to-marks').focus()
}
function zoomBy(v) {
  if (!at || document.querySelector('.cover').hidden === false) return
  const view = $('view'), sheet = view.firstElementChild, before = sheet?.getBoundingClientRect(), b = view.getBoundingClientRect()
  const x = before ? (b.left + b.width / 2 - before.left) / zoom : 0, y = before ? (b.top + b.height / 2 - before.top) / zoom : 0
  zoom = zoomOf(Math.round((typeof v === 'number' ? zoom * v : 1) * 100))
  keepPlace(); fit(); drawZoom()
  if (sheet && before) {
    const after = sheet.getBoundingClientRect()
    view.scrollLeft = Math.max(0, after.left - b.left + x * zoom - b.width / 2)
    view.scrollTop = Math.max(0, after.top - b.top + y * zoom - b.height / 2)
  }
}
const stamp = () => at + '@' + (original ? 'original' : now?.pages[at])
let drawn = ''
/** Show the page; a changed one is swapped in once it is there, at the same place. */
let typed = false
function show1() {
  // Words being typed on the page are not taken away; the new page comes after.
  if (!page() || typed || drawn === stamp()) return
  const same = drawn.startsWith(at + '@'); drawn = stamp()
  let sheet = $('view').firstChild
  // The new page is drawn behind the one that shows, and that one goes when it is there.
  const last = [...$('view').children]
  if (!sheet || !same) { sheet = el('div', { className: 'sheet' + (last.some((x) => x.classList.contains('up')) ? ' up' : '') }); $('view').prepend(sheet) }
  const f = el('iframe', { title: page().name, sandbox: 'allow-scripts', src: '/book/page/' + at + '?' + (original ? 'original' : 'v=' + now.pages[at]) }), old = [...last.filter((x) => x !== sheet), ...sheet.children]
  frame = f
  let up; f.up = new Promise((r) => { up = r })
  f.done = () => { up(); setTimeout(f.show, 1200) }
  f.show = () => { if (f.shown || frame !== f) return; f.shown = true; sheet.classList.add('up'); const held = old.includes(document.activeElement); for (const o of old) o.remove(); if (held) f.focus() }
  setTimeout(f.done, 4000)
  sheet.prepend(f); fit()
  // The page that is going hears no more keys.
  if (!same && document.activeElement?.localName === 'iframe') document.activeElement.blur()
}
const marksIn = () => (original ? [] : data.findings.filter((f) => f.page === at && f.selector).map((f) => ({ id: keyOf(f), note: f.title, selector: f.selector, found: letterOf(f), on: open === keyOf(f) })).concat(data.marks.filter((m) => m.page === at && !m.built && (!m.area || m.size === size)).map((m) => ({ id: m.id, note: m.note, lp: m.element?.lp, selector: m.element?.selector, area: m.area, done: m.status === 'done', on: on === m.id }))))
addEventListener('message', (e) => {
  if (!frame || e.source !== frame.contentWindow || !e.data?.loupe) return
  const d = e.data
  if (d.loupe === 'ready') { tell({ loupe: 'set', mode: original ? 'use' : mode, marks: marksIn(), k, scroll: scrolls[at] ?? [0, 0], chosen: (original ? null : fresh1?.lp) ?? picked?.lp ?? null, area }); frame.done() }
  else if (d.loupe === 'painted') { frame.show(); if (fresh1 && !original) { const n = fresh1; fresh1 = null; tell({ loupe: 'show', lp: n.lp, near: true }); frame.focus(); if (n.type) tell({ loupe: 'type' }) } }
  else if (d.loupe === 'swap') { if (picked?.pic) pictures(picked.lp) }
  else if (d.loupe === 'dropped') { if (d.file instanceof Blob) dropped(d.file, d.lp) }
  else if (d.loupe === 'scroll') scrolls[at] = d.at
  else if (d.loupe === 'held') { spot = d.box; bar() }
  else if (d.loupe === 'chosen') { picked = d.element; area = null; if (picked && on) { on = null; tell({ loupe: 'set', marks: marksIn() }) } margin(); bar() }
  else if (d.loupe === 'area') { area = d.area; picked = null; if (on) { on = null; tell({ loupe: 'set', marks: marksIn() }) } margin(); if (!d.keep) setTimeout(() => $('write').querySelector('textarea')?.focus()) }
  else if (d.loupe === 'resize') act({ change: d.id, area: d.area })
  else if (d.loupe === 'found') { asks.get(d.ask)?.(d.elements); asks.delete(d.ask) }
  else if (d.loupe === 'mark') { const m = data.marks.find((x) => x.id === d.id); if (!m && data.findings.some((f) => keyOf(f) === d.id)) { open = d.id; on = null; document.querySelector('.open').classList.add('marks'); margin(); tell({ loupe: 'set', marks: marksIn() }); $('notes').querySelector('.on')?.scrollIntoView({ block: 'nearest' }) } if (m) { document.querySelector('.open').classList.add('marks'); show(m, false) } }
  else if (d.loupe === 'edit') change(d.op, d.element, d.redraw)
  else if (d.loupe === 'typing') { typed = d.on; if (!typed) setTimeout(() => saving.then(show1), 300) }
  else if (d.loupe === 'go') follow(d)
  else if (d.loupe === 'key') keys(d.key)
})
const same = (a, b) => { const [x, y] = [a, b].map((t) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')); return !!y && x.startsWith(y) }
/** Links and buttons lead to the pages the booklet has. */
function follow({ href, label }) {
  const bare = (u) => { try { const x = new URL(u); return x.origin + x.pathname.replace(/\/$/, '') + x.search + (/^#!?\//.test(x.hash) ? x.hash : '') } catch { return u } }
  const p = page(), to = data.pages.find((x) => (x.of === at || x.of === p.of) && label && x.path && same(label, x.path.at(-1))) ?? (href && data.pages.find((x) => !x.of && bare(x.url) === bare(href)))
  if (to && to.id !== at) go(to.id); else if (!to && href) toast('That page is not in the booklet')
}
async function go(id, push = true) { if (id === at && push) return; at = id; picked = area = on = open = spot = fresh1 = null; shut(); bar(); told = ''; original = false; keepPlace(push); known = {}; draw(); show1(); if (id) known = await get('/book/known/' + id + '.json').catch(() => ({})) }
function setMode(m) { original = false; mode = m; picked = area = null; bar(); draw(); show1(); tell({ loupe: 'set', mode, chosen: null, area: null }) }
const stepBy = async (by) => { await saving; try { await post('step', { page: at, by }); drawn = ''; await load() } catch { toast(by < 0 ? 'Nothing to undo' : 'Nothing to redo') } }
const given = () => { const g = $('given'); if (!g) return null; g.remove(); return JSON.parse(g.textContent) }
async function load() { const first = !now; data = given() ?? await get('/book/data.json'); plant(); now = data.now; if (first) { readPlace(); const id = at; at = null; if (id) return go(id, false) } else if (at && !page()) at = null; draw(); if (at) { show1(); tell({ loupe: 'set', marks: marksIn() }) } }
/** Following the app is how it should be, so it says nothing; only when it can't. */
function sayLive(l) {
  const wrong = !l ? 'Not connected' : l.problem && !l.busy ? 'App not running' : ''
  $('live').hidden = !wrong
  if ($('live-t').textContent !== wrong) $('live-t').textContent = wrong
  $('live').title = !l ? 'Start the gallery again. What you wrote is kept.' : wrong ? l.problem + '. The pages show it as it was last.' : ''
}
/** Take the app's pages again now, and draw this one anew. The button turns until all of them are in. */
let version = null, renewing = false
const renewed = (say) => { renewing = false; $('refresh').removeAttribute('aria-busy'); if (say) toast(say) }
$('refresh').onclick = async () => {
  if (renewing) return
  $('refresh').setAttribute('aria-busy', 'true')
  try { await saving; await post('refresh', { page: at }); drawn = ''; await load(); renewing = true } catch { renewed('Loupe is not answering. Open the booklet again from its panel or your chat.') }
}
async function look() {
  try { const n = await get('/book/now.json?page=' + encodeURIComponent(at ?? '')), changed = JSON.stringify([n.book, n.marks, n.pages, n.reviews]) !== JSON.stringify([now?.book, now?.marks, now?.pages, now?.reviews]); if (data.waiting !== n.waiting) { data.waiting = n.waiting; if (at) margin() } if (changed) { await saving; await load() } sayLive(n.live); if (JSON.stringify(n.thumbs) !== JSON.stringify(data.thumbs)) { data.thumbs = n.thumbs; if (at) drawList() } if (renewing && !n.live?.busy) renewed(n.live?.problem ? 'The app is not running. These are its last pages.' : 'Up to date'); newer(n.version) } catch { sayLive(null) }
  setTimeout(look, document.hidden ? 2000 : 400)
}
/** Loupe was updated behind this page: load it anew, but not while something is being written. */
function newer(v) { version ??= v; if (v !== version && !typed && ![...document.querySelectorAll('textarea,input[type=text]')].some((x) => x.value.trim() && x.offsetParent)) location.reload() }
/** The page before or after this one, in the order of the list. */
const beside = (by) => { const i = order.findIndex((p) => p.id === shown()); return i < 0 ? null : order[i + by] ?? null }
const turn = (by) => { const to = beside(by); if (to) go(to.id) }
function keys(key) {
  const m = { v: 'use', p: 'edit', d: 'draw', e: 'edit' }[key]
  if (!at) return
  if (key === 'a') return adds(); if (key === '/') { closeMore(); closeMarks(); document.querySelector('.open').classList.add('pages'); $('to-pages').setAttribute('aria-expanded', 'true'); setTimeout(() => { $('q').focus(); $('q').select() }) } else if (m) { closeMore(); setMode(m) } else if (key === 'undo') stepBy(-1); else if (key === 'redo') stepBy(1); else if (key === 'Escape') { if ($('more-tools').classList.contains('open')) closeMore(true); else if (document.querySelector('.open').classList.contains('pages')) closePages(true); else if (document.querySelector('.open').classList.contains('marks')) closeMarks(true); else if (!$('adds').hidden) shut(true); else if (picked || area) { clear(); margin() } else if (on) { on = null; margin(); tell({ loupe: 'set', marks: marksIn() }) } else if (mode !== 'edit') setMode('edit') }
  else if (/^(Delete|Backspace)$/.test(key)) { if (mode === 'edit') drop() } else if (key === 'double') twice()
  else if (/^(j|k|ArrowLeft|ArrowRight)$/.test(key) && (key.length === 1 || mode === 'use' || (mode === 'edit' && !picked))) turn(/^(j|ArrowRight)$/.test(key) ? 1 : -1); else if (/^(Arrow|Enter)/.test(key) && mode !== 'use' && !(mode === 'draw' && key === 'Enter')) tell({ loupe: 'key', key })
}
addEventListener('keydown', (e) => { if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return; if (e.ctrlKey || e.metaKey) { if (/^[+=0-]$/.test(e.key) && at) { e.preventDefault(); e.key === '0' ? zoomBy('fit') : zoomBy(e.key === '-' ? 0.8 : 1.25) } else if (/^[zy]$/i.test(e.key)) { e.preventDefault(); keys(e.key === 'y' || e.shiftKey ? 'redo' : 'undo') } else if (/^d$/i.test(e.key) && picked && at) { e.preventDefault(); keys('double') } return } if (e.altKey || (e.key === 'Enter' && e.target.tagName === 'BUTTON')) return; if (/^[+=0-]$/.test(e.key) && at) { e.preventDefault(); e.key === '0' ? zoomBy('fit') : zoomBy(e.key === '-' ? 0.8 : 1.25); return } if (/^Arrow/.test(e.key) && at && mode !== 'use') e.preventDefault(); keys(e.key) })
for (const m of ['edit', 'draw', 'use']) $('m-' + m).onclick = () => setMode(m)
$('q').oninput = drawList
$('q').onkeydown = (e) => { if (e.key === 'Enter') $('list').querySelector('button')?.click(); if (e.key === 'Escape') { if (document.querySelector('.open').classList.contains('pages')) { e.preventDefault(); closePages(true) } else { $('q').value = ''; drawList(); $('q').blur() } } }
$('back').onclick = () => turn(-1); $('on').onclick = () => turn(1)
$('undo').onclick = () => stepBy(-1); $('redo').onclick = () => stepBy(1)
$('theme').onclick = () => page()?.twin && go(page().twin.id)
$('original').onclick = () => { original = !original; picked = area = null; bar(); draw(); show1() }
$('size').onchange = (e) => { size = e.target.value; keepPlace(); form = ''; area = null; fit(); draw(); tell({ loupe: 'set', marks: marksIn(), area: null }) }
$('more-size').onchange = (e) => { $('size').value = e.target.value; $('size').onchange({ target: $('size') }); closeMore(true) }
$('zoom-out').onclick = () => zoomBy(0.8)
$('zoom-in').onclick = () => zoomBy(1.25)
$('zoom-fit').onclick = () => zoomBy('fit')
$('more').onclick = toggleMore
$('close-more').onclick = () => closeMore(true)
for (const [id, action] of [['more-m-edit', 'm-edit'], ['more-m-draw', 'm-draw'], ['more-m-use', 'm-use'], ['more-undo', 'undo'], ['more-redo', 'redo'], ['more-original', 'original'], ['more-fit', 'zoom-fit'], ['more-zoom-out', 'zoom-out'], ['more-zoom-in', 'zoom-in']]) $(id).onclick = () => { $(action).click(); closeMore(true) }
$('begin').onclick = () => go(order[0].id)
$('cover').onclick = () => go(null)
$('to-pages').onclick = () => { const open = document.querySelector('.open'), now = !open.classList.contains('pages'); closeMarks(); open.classList.toggle('pages', now); $('to-pages').setAttribute('aria-expanded', String(now)); if (now) { $('q').focus(); $('q').select() } else $('to-pages').focus() }
$('to-marks').onclick = () => { const open = document.querySelector('.open'), now = !open.classList.contains('marks'); closePages(); open.classList.toggle('marks', now); $('to-marks').setAttribute('aria-expanded', String(now)); if (now) $('close-marks').focus(); else $('to-marks').focus() }
$('close-pages').onclick = () => closePages(true)
$('close-marks').onclick = () => closeMarks(true)
let text = ''
const copyText = async () => { try { await navigator.clipboard.writeText(text); return true } catch { return false } }
$('send').onclick = () => next.do?.(); $('also').onclick = () => give('build')
async function give(what) {
  $('send').disabled = true
  try { const d = await post(what, { page: at }); text = d.text; told = { waiting: 'The agent has it.', chat: 'Sent to your chat.', next: 'It goes with the next message you send in the chat. To give it now, copy it.' }[d.via]; await load() } catch (e) { toast('Not sent: ' + e.message + '. It is saved.'); margin() }
}
$('copy').onclick = async () => { if (!text) text = (await post(next.what ?? 'send', { page: at }).catch(() => ({}))).text ?? ''; toast(await copyText() ? 'Copied. Paste it into the chat.' : 'The browser did not allow copying') }
$('how-copy').onclick = async () => { text = data.command; toast(await copyText() ? 'Copied' : 'Select it and copy'); text = '' }
$('add').onclick = adds
$('adds').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); return shut(true) } const all = [...$('adds').querySelectorAll('button')], i = all.indexOf(document.activeElement), to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1 }[e.key]; e.stopPropagation(); if (to != null) { e.preventDefault(); all[(to + all.length) % all.length].focus() } })
$('more-tools').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeMore(true); return } const all = [...$('more-tools').querySelectorAll('button:not(:disabled),select')].filter((x) => x.offsetParent), i = all.indexOf(document.activeElement), by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (by) { e.preventDefault(); e.stopPropagation(); all[(i + by + all.length) % all.length].focus() } })
addEventListener('pointerdown', (e) => { const open = document.querySelector('.open'); if (e.target === open) { if (open.classList.contains('pages')) closePages(true); else if (open.classList.contains('marks')) closeMarks(true) } if (!$('adds').contains(e.target) && !$('add').contains(e.target)) shut(); if (!$('more-tools').contains(e.target) && !$('more').contains(e.target)) closeMore() })
addEventListener('blur', () => setTimeout(() => { if (document.activeElement === frame) shut() }))
// A picture dropped beside the page must not take the booklet's place.
for (const t of ['dragover', 'drop']) addEventListener(t, (e) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); const f = [...e.dataTransfer.files].find((x) => x.type.startsWith('image/')); if (t === 'drop' && f && at) dropped(f, null) } })
addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/')); if (f && at) { e.preventDefault(); dropped(f, null) } })
addEventListener('popstate', () => { const was = at; readPlace(); const id = at; at = was; id === was ? (fit(), draw()) : go(id, false) })
// Let go of outside the page: the drag in it ends too.
addEventListener('pointerup', () => tell({ loupe: 'drop' }))
addEventListener('resize', () => { closeMore(); fit() }); new ResizeObserver(fit).observe($('view'))
$('view').addEventListener('wheel', (e) => {
  if (!e.ctrlKey && !e.metaKey) return
  e.preventDefault(); zoomBy(Math.exp(-e.deltaY * 0.002))
}, { passive: false })
load().catch((e) => toast(e.message)).then(look)
`

const B = (id: string, label: string, more = ''): string =>
  `<button type="button" id="${id}"${more}>${label}</button>`
const I = (path: string): string =>
  `<svg class="tool-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="${path}"/></svg>`
const T = (id: string, label: string, path: string, more = ''): string =>
  B(id, I(path) + `<span class="tool-label">${label}</span>`, ` class="tool-button"${more}`)

export const bookPage = ({ nav = '', sidecar = false, data = null }: BookPageOptions = {}): string => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="color-scheme" content="light dark">${WHOLE}<meta name="viewport" content="width=device-width,initial-scale=1"><title>Loupe booklet</title>${ICON}<style>${CSS}${STYLE}</style></head>
<body${sidecar ? ' data-sidecar' : ''}><div class="book">
${brandBar({ crumb: B('cover', '<span id="name"></span>', ' title="To the cover"'), nav, end: '<span class="live" id="live" role="status" hidden><i></i><span id="live-t"></span></span>' + REFRESH })}
<main class="cover"><div class="face"><i class="lens"></i><i class="lens edge"></i><h1 id="title"></h1><p class="sub" id="sub"></p><div class="go">${B('begin', 'Open the booklet', ' class="main"')}<div class="empty-book" id="how" hidden><code class="mono" id="how-code"></code><p>${B('how-copy', 'Copy', ' class="main"')}</p></div></div></div><div class="contents scrolls" id="cover-list"></div></main>
<div class="open" hidden><div class="rail-left"><div class="find"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/></svg><input id="q" type="search" placeholder="Find a screen" aria-label="Find a screen" autocomplete="off">${B('close-pages', I('M3.5 3.5 12.5 12.5M12.5 3.5 3.5 12.5'), ' aria-label="Close screens" title="Close screens"')}</div><nav class="contents scrolls" id="list" aria-label="Screens"></nav></div>
<main class="desk"><div class="titles" id="titles"></div><div id="view"></div><div id="bar" role="toolbar" aria-label="Change what is chosen" hidden></div><div id="adds" role="group" aria-label="Add" hidden></div><div id="more-tools" role="menu" aria-label="More tools" aria-hidden="true"><div class="popover-title"><span>Tools</span>${B('close-more', I('M3.5 3.5 12.5 12.5M12.5 3.5 3.5 12.5'), ' role="menuitem" aria-label="Close tools" title="Close tools"')}</div>
${B('more-m-edit', I('m10.5 2.5 3 3L5 14H2v-3zM9 4l3 3') + '<span>Edit</span>', ' role="menuitem"')}${B('more-m-draw', I('M3 3h10v10H3zM5 3v-1M11 14v-1') + '<span>Draw</span>', ' role="menuitem"')}${B('more-m-use', I('M2.5 8s2-4 5.5-4 5.5 4 5.5 4-2 4-5.5 4-5.5-4-5.5-4zM8 6.2v3.6') + '<span>Preview</span>', ' role="menuitem"')}<hr><div class="more-zoom" role="group" aria-label="Preview zoom">${B('more-zoom-out', I('M6.5 2.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM3.5 10.5 1.8 12.2M4.5 6.5h4'), ' aria-label="Zoom out" title="Zoom out"')}<output id="more-zoom-value" aria-label="Zoom level">100%</output>${B('more-zoom-in', I('M6.5 2.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM3.5 10.5 1.8 12.2M4.5 6.5h4M6.5 4.5v4'), ' aria-label="Zoom in" title="Zoom in"')}</div>${B('more-fit', I('M2.5 6V3h3M10.5 3h3v3M13.5 10v3h-3M5.5 13h-3v-3') + '<span>Fit preview</span>', ' role="menuitem"')}<hr>${B('more-undo', I('M6 3 2.5 6.5 6 10M3 6.5h6a4 4 0 0 1 4 4') + '<span>Undo</span>', ' role="menuitem"')}${B('more-redo', I('m10 3 3.5 3.5L10 10M13 6.5H7a4 4 0 0 0-4 4') + '<span>Redo</span>', ' role="menuitem"')}${B('more-original', I('M4 2.5h5l3 3v8H4zM9 2.5v3h3') + '<span>Original</span>', ' role="menuitem"')}<label>Size <select id="more-size" aria-label="Size"></select></label>
</div><div id="say" role="status" hidden></div>
<div class="rail">${B('back', '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg>', ' class="turn"')}<div role="toolbar" aria-label="Tools">${T('to-pages', 'Screens', 'M2.5 4h11M2.5 8h11M2.5 12h11', ' title="All screens (/)" aria-haspopup="true" aria-expanded="false" aria-controls="list"')}${T('m-edit', 'Edit', 'm10.5 2.5 3 3L5 14H2v-3zM9 4l3 3', ' title="Click anything to change it (E)"')}${T('m-draw', 'Draw', 'M3 3h10v10H3zM5 3v-1M11 14v-1', ' title="Draw around an area and say what should change (D)"')}${T('add', 'Add', 'M3 8h10M8 3v10', ' title="Add words, a picture or a shape (A)" aria-haspopup="true" aria-expanded="false" aria-controls="adds"')}${T('m-use', 'Preview', 'M2.5 8s2-4 5.5-4 5.5 4 5.5 4-2 4-5.5 4-5.5-4-5.5-4zM8 6.2v3.6', ' title="Try the page: links lead to other pages (V)"')}<hr>${T('undo', 'Undo', 'M6 3 2.5 6.5 6 10M3 6.5h6a4 4 0 0 1 4 4', ' title="Take back the last change to this page (Ctrl+Z)"')}${T('redo', 'Redo', 'm10 3 3.5 3.5L10 10M13 6.5H7a4 4 0 0 0-4 4', ' title="Bring it back (Ctrl+Y)"')}${T('original', 'Original', 'M4 2.5h5l3 3v8H4zM9 2.5v3h3', ' title="Show the page as it is in the app"')}<hr>${B('theme', 'Light', ' title="See it in the other theme" hidden')}<select id="size" aria-label="Size" title="The size to see it at"></select><hr>${B('zoom-out', I('M6.5 2.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM3.5 10.5 1.8 12.2M4.5 6.5h4'), ' class="zoom-control" aria-label="Zoom out" title="Zoom out (-)"')}<output id="zoom-value" class="zoom-value" aria-label="Zoom level">100%</output>${B('zoom-in', I('M6.5 2.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM3.5 10.5 1.8 12.2M4.5 6.5h4M6.5 4.5v4'), ' class="zoom-control" aria-label="Zoom in" title="Zoom in (+)"')}${T('zoom-fit', 'Fit', 'M2.5 6V3h3M10.5 3h3v3M13.5 10v3h-3M5.5 13h-3v-3', ' title="Fit the preview (0)"')}${T('more', 'More tools', 'M3.5 8h.01M8 8h.01M12.5 8h.01', ' title="More tools" aria-haspopup="menu" aria-expanded="false" aria-controls="more-tools"')}${T('to-marks', 'Marks', 'm8 2 6 3-6 8-6-8z', ' title="Marks and redraw notes" aria-haspopup="true" aria-expanded="false" aria-controls="notes"')}</div>${B('on', '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg>', ' class="turn"')}</div></main>
<aside class="margin" aria-label="Marks">${B('close-marks', I('M3.5 3.5 12.5 12.5M12.5 3.5 3.5 12.5'), ' aria-label="Close marks" title="Close marks"')}<div class="write" id="write" hidden></div><div class="notes scrolls" id="notes"></div><div class="send"><p id="told" role="status"></p>${B('send', 'Redraw', ' class="main"')}${B('also', '', ' class="quiet" hidden')}${B('copy', 'Copy it', ' class="quiet" hidden')}</div></aside></div>
</div>${given(data)}<script>${SCRIPT}</script><i id="page-end" hidden></i></body></html>`
