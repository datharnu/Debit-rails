"""Build the editable HTML pitch, print source and checked illustrative economics.

The PDF is printed from pitch/index.html with Chrome. No protocol build required.
"""
from pathlib import Path
from math import ceil
import json
import shutil

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'pitch'
OUT.mkdir(exist_ok=True)
(OUT / 'assets').mkdir(exist_ok=True)
shutil.copyfile(ROOT / 'evidence/shared-financing-desktop.png', OUT / 'assets/product.png')

advance, interest, origination, share = 8000, .03, .01, .10
income = advance * interest
revenue = advance * origination + income * share
lender = income * (1 - share)
fixed, variable, days = 3000, 20, 45
gross_count = ceil(fixed / revenue)
contribution = revenue - variable
count = ceil(fixed / contribution)
capital = count * advance * days / 30
model = dict(currency='USD-equivalent illustration, not an FX quote', advance=advance,
    term_days=days, financing_interest=income, origination_fee=advance*origination,
    supplier_total_cost=income+advance*origination, protocol_revenue=revenue,
    lender_gross_income=lender, monthly_fixed_cost_assumption=fixed,
    variable_cost_per_invoice_assumption=variable, contribution_per_paid_invoice=contribution,
    gross_revenue_invoice_threshold=gross_count, contribution_invoice_threshold=count,
    fully_utilized_partner_capital=capital, committed_capital_at_80pct_utilization=capital/.8,
    full_principal_loss_good_invoice_equivalent=advance/lender,
    note='Assumptions only. No customer quote, committed capital, actual revenue or measured operating costs. Fees earned only when repayment covers the lender-first waterfall. Loss sensitivity assumes no recovery.')
assert revenue == 104 and contribution == 84 and count == 36 and capital == 432000
(OUT / 'economics.json').write_text(json.dumps(model, indent=2)+'\n')

slides = []
def slide(title, body, source, notes, cls=''):
    slides.append(dict(title=title, body=body, source=source, notes=notes, cls=cls))

from pitch_plain import populate
populate(slide)
assert len(slides) == 10

css = '''
*{box-sizing:border-box} :root{--paper:#f6f3ea;--ink:#1c2430;--green:#105b50;--line:#cec9b9;--muted:#565b58}
html,body{margin:0;background:#172921;color:var(--ink);font-family:Arial,sans-serif}body{overflow:hidden}a{color:var(--green);text-underline-offset:4px}button{font:inherit;cursor:pointer}#stage{position:absolute;left:50%;top:50%;width:1440px;height:810px;transform-origin:0 0}
.slide{display:none;position:absolute;inset:0;width:1440px;height:810px;padding:75px 86px 82px;background:var(--paper);overflow:hidden;background-image:repeating-linear-gradient(transparent 0 39px,#cbc5b51c 39px 40px)}.slide.on{display:block}.kicker{font-size:14px;letter-spacing:2px;text-transform:uppercase;color:var(--green);margin:0 0 22px}h1,h2,h3,p{margin-top:0}h1,h2,.large,.founder{font-family:Georgia,serif;font-weight:400}h2{font-size:48px;line-height:1.1;margin-bottom:34px;letter-spacing:-1.5px}h3{font-size:23px;margin-bottom:18px;line-height:1.2}p{font-size:23px;line-height:1.45;margin-bottom:22px}.large{font-size:42px;line-height:1.2;letter-spacing:-.6px}.lead{font-size:27px;line-height:1.4}.small{font-size:17px;line-height:1.45;margin-top:24px}.subtitle{font-size:21px;color:var(--muted);margin-top:-15px;margin-bottom:38px}.split{display:grid;grid-template-columns:1fr 1fr;gap:64px}.ledger{border-left:2px solid var(--line);padding-left:36px}dl{margin:0}dt{font-size:21px;font-weight:bold;color:var(--green)}dd{font-size:23px;line-height:1.4;margin:6px 0 25px}.foot{position:absolute;bottom:26px;left:86px;right:86px;display:flex;gap:22px;align-items:flex-end;font-size:12px;line-height:1.4;color:var(--muted)}.foot .symbol{background:var(--green);color:white;padding:6px 8px;font-size:19px}.foot .source{flex:1}.foot .num{font-size:14px}.flow,.timeline{display:grid;grid-template-columns:repeat(3,1fr);gap:36px}.flow b{font:45px Georgia,serif;color:var(--green);display:block;margin-bottom:26px}.flow p,.timeline p{font-size:23px}.flow>div,.timeline>div{border-top:2px solid var(--green);padding-top:18px}.band{margin-top:30px;padding:22px 26px;background:#e3ece5;font-size:23px;line-height:1.5}.band b{color:var(--green);display:inline-block;min-width:130px}.proof{display:grid;grid-template-columns:1.55fr 1fr;gap:42px;align-items:start}.proof img{width:100%;height:365px;object-fit:cover;object-position:top;border:1px solid var(--line)}.proof p{font-size:22px}.metric{display:flex;align-items:center;gap:22px;margin:0 0 15px}.metric strong{font:58px Georgia,serif;color:var(--green)}.metric span{font-size:23px}table{border-collapse:collapse;width:100%;font-size:22px;line-height:1.35}td,th{padding:18px 0;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}td:last-child,th:last-child{text-align:right;white-space:nowrap;padding-left:18px;font-variant-numeric:tabular-nums}.total{font-weight:bold;color:var(--green)}.total td{border-bottom:2px solid var(--green)}.money{margin-bottom:24px}.money strong{display:block;font:68px Georgia,serif;color:var(--green)}.money span{font-size:22px}.risk{background:var(--green);color:var(--paper);padding:32px 38px}.risk>strong{font:112px Georgia,serif}.risk h3{margin:8px 0 20px}.timeline span{display:block;color:var(--green);font-size:18px;margin-bottom:24px}.closing-line{margin-top:45px;color:var(--green)}.founder{font-size:60px;line-height:1.1}.ask td{padding:13px 0;font-size:21px}.ask .large{font-size:37px}.ask p{font-size:22px}.ask a{display:inline-block;font-size:18px;margin-top:6px}.ask .small{font-size:15px}.cover{padding:0}.cover-copy{position:absolute;top:94px;left:86px;width:760px}.cover h1{font-size:78px;line-height:1.04;letter-spacing:-3px;margin:25px 0 30px}.eyebrow{font-size:17px;letter-spacing:1px;text-transform:uppercase;color:var(--green)}.byline{font-size:21px;margin-top:42px}.date{font-size:16px;font-style:italic;color:var(--muted)}.cover-art{position:absolute;right:0;top:0;bottom:0;width:490px;background:var(--green);display:grid;place-items:center}.mark{position:absolute;top:70px;right:55px;color:var(--paper);font-size:80px}.invoice{background:var(--paper);width:345px;min-height:375px;padding:38px 28px;transform:rotate(-5deg);box-shadow:16px 18px 0 #093f36}.invoice>span{font:12px Arial;letter-spacing:1px}.invoice h3{font:44px Georgia;margin:26px 0}.invoice p{font-size:19px;border-bottom:1px solid var(--line);padding-bottom:13px}.invoice strong{font-size:13px;color:var(--green);border:2px solid var(--green);padding:8px;display:inline-block}.cover .foot{right:520px}.speaker-notes{display:none}nav{position:fixed;bottom:12px;right:18px;display:flex;align-items:center;gap:10px;background:#12251f;color:white;padding:8px 12px;border-radius:4px;font-size:14px}nav button{background:transparent;border:1px solid #75887e;color:white;padding:5px 10px}#notes{display:none;position:fixed;bottom:60px;right:18px;width:480px;max-height:40vh;overflow:auto;background:white;padding:20px;font-size:16px;line-height:1.5;border:2px solid var(--green)}body.notes #notes{display:block}body.overview{overflow:auto}body.overview #stage{position:static;transform:none!important;width:auto;height:auto;display:grid;grid-template-columns:repeat(2,1fr);gap:20px;padding:30px}body.overview .slide{display:block;position:relative;zoom:.4;cursor:pointer}
@page{size:15in 8.4375in;margin:0}@media print{html,body{background:white;overflow:visible;width:1440px}#stage{position:static!important;transform:none!important;width:1440px;height:auto}.slide,.slide.on{display:block;position:relative;break-after:page;page-break-after:always;print-color-adjust:exact;-webkit-print-color-adjust:exact}.slide:last-child{break-after:auto}nav,#notes{display:none!important}}
'''
css += ".stages{display:grid;grid-template-columns:1fr 1fr;gap:64px}.stages>div{border-top:2px solid var(--green);padding-top:18px}.stages p{font-size:21px;margin-bottom:10px}.stages .money strong{font-size:62px}.stages .money{margin-bottom:12px}.slide:last-child .band{margin-top:18px;padding:14px 20px;font-size:21px}.slide:last-child>.small{font-size:15px;margin-top:16px}.compact p{font-size:21px;margin-bottom:18px}.economics .money strong{font-size:54px}"
sections=[]
for i,s in enumerate(slides):
    heading='' if i==0 else f'<p class="kicker">InvoiceFlow / business proposition</p><h2>{s["title"]}</h2>'
    sections.append(f'''<section class="slide {s['cls']} {'on' if i==0 else ''}" data-title="{s['title']}">{heading}{s['body']}<footer class="foot"><span class="symbol">↳</span><span class="source">{s['source']}</span><span class="num">{i+1:02d} / {len(slides):02d}</span></footer><aside class="speaker-notes">{s['notes']}</aside></section>''')
js='''const slides=[...document.querySelectorAll('.slide')];let index=Math.max(0,Math.min(slides.length-1,(parseInt(location.hash.slice(1))||1)-1));function fit(){const scale=Math.min(innerWidth/1440,innerHeight/810);document.querySelector('#stage').style.transform=`scale(${scale}) translate(-50%,-50%)`;}function show(n){index=(n+slides.length)%slides.length;slides.forEach((s,i)=>s.classList.toggle('on',i===index));document.querySelector('#count').textContent=`${index+1} / ${slides.length}`;document.querySelector('#notes').textContent=slides[index].querySelector('aside').textContent;history.replaceState(null,'','#'+(index+1));}document.querySelector('#next').onclick=()=>show(index+1);document.querySelector('#prev').onclick=()=>show(index-1);document.querySelector('#present').onclick=()=>document.body.classList.toggle('notes');document.querySelector('#print').onclick=()=>print();slides.forEach((s,i)=>s.onclick=()=>{if(document.body.classList.contains('overview')){document.body.classList.remove('overview');show(i);fit();}});addEventListener('keydown',e=>{if(e.key==='ArrowRight'||e.key===' '){e.preventDefault();show(index+1);}if(e.key==='ArrowLeft')show(index-1);if(e.key==='Home')show(0);if(e.key==='End')show(slides.length-1);if(e.key==='Escape')document.body.classList.toggle('overview');if(e.key.toLowerCase()==='p')document.body.classList.toggle('notes');});addEventListener('resize',fit);fit();show(index);'''
html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>InvoiceFlow — Business pitch</title><meta name="description" content="InvoiceFlow business pitch: a $40,000 validation programme for partner-led invoice financing."><style>'+css+'</style></head><body><main id="stage">'+''.join(sections)+'</main><nav aria-label="Slide controls"><button id="prev" aria-label="Previous slide">←</button><span id="count"></span><button id="next" aria-label="Next slide">→</button><button id="present" aria-label="Toggle presenter notes">Notes</button><button id="print">Print PDF</button></nav><div id="notes"></div><script>'+js+'</script></body></html>'
(OUT / 'index.html').write_text(html)
notes='# InvoiceFlow presenter notes\n\n'
for i,s in enumerate(slides): notes+=f'## {i+1}. {s["title"]}\n\n{s["notes"]}\n\n'
(OUT / 'PRESENTER_NOTES.md').write_text(notes)
public = ROOT / 'off-chain/web/public/pitch'
(public / 'assets').mkdir(parents=True, exist_ok=True)
shutil.copyfile(OUT / 'index.html', public / 'index.html')
shutil.copyfile(OUT / 'assets/product.png', public / 'assets/product.png')
if (OUT / 'InvoiceFlow-Pitch.pdf').exists():
    shutil.copyfile(OUT / 'InvoiceFlow-Pitch.pdf', public / 'InvoiceFlow-Pitch.pdf')
print(f'Built {len(slides)} slides and verified illustrative economics in {OUT}')
